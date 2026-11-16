/**
 * Domain schema validation and normalization.
 *
 * Structural validation uses zod; cross-reference integrity (object ids,
 * relation endpoints, action targets, policy action refs, glossary object refs,
 * nested ref properties) is checked explicitly afterwards. Validation never
 * touches the filesystem — callers persist only when `ok === true`.
 */
import { z } from 'zod'
import type {
  OntologyActionDef,
  OntologyActionKind,
  OntologyGlossaryTerm,
  OntologyManifest,
  OntologyObjectDef,
  OntologyPolicyRule,
  OntologyPolicySet,
  OntologyPropertyDef,
  OntologyRelationCardinality,
  OntologyRelationDef,
  OntologySchemaBundle,
} from './types.ts'

/* ------------------------------------------------------------------ */
/* zod schemas (raw YAML/JSON shape)                                   */
/* ------------------------------------------------------------------ */

const RiskSchema = z.enum(['low', 'medium', 'high', 'critical'])
const DecisionSchema = z.enum(['allow', 'require_approval', 'deny'])
const PropertyTypeSchema = z.enum(['string', 'number', 'boolean', 'date', 'enum', 'ref'])
const ActionKindSchema = z.enum(['read', 'create', 'update', 'delete'])
const RelationCardinalitySchema = z.enum(['one-to-one', 'one-to-many', 'many-to-one', 'many-to-many'])

const NamePattern = /^[a-z][A-Za-z0-9_]*$/
const ObjectIdPattern = /^[A-Z][A-Za-z0-9]*$/
const SnakeIdPattern = /^[a-z][a-z0-9_]*$/
const DomainIdPattern = /^[a-z][a-z0-9-]*$/

const PropertyDefSchema = z
  .object({
    name: z.string().min(1).max(80).regex(NamePattern, 'property name must be camelCase'),
    type: PropertyTypeSchema,
    required: z.boolean().optional(),
    enum: z.array(z.string().min(1)).min(1).optional(),
    ref: z.string().min(1).max(120).optional(),
    description: z.string().optional(),
  })
  .strict()
  .superRefine((prop, ctx) => {
    if (prop.type === 'enum' && (!prop.enum || prop.enum.length === 0)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'enum properties must declare at least one enum value', path: ['enum'] })
    }
    if (prop.type !== 'enum' && prop.enum !== undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'enum values are only allowed for enum properties', path: ['enum'] })
    }
    if (prop.type === 'ref' && !prop.ref) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'ref properties must declare a target object in `ref`', path: ['ref'] })
    }
    if (prop.type !== 'ref' && prop.ref !== undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: '`ref` is only allowed for ref properties', path: ['ref'] })
    }
  })

const ObjectDefSchema = z
  .object({
    id: z.string().min(1).max(80).regex(ObjectIdPattern, 'object id must be PascalCase'),
    label: z.string().min(1).max(120),
    description: z.string().optional(),
    projectScoped: z.boolean().default(false),
    properties: z.array(PropertyDefSchema).default([]),
  })
  .strict()

const RelationDefSchema = z
  .object({
    id: z.string().min(1).max(120).regex(SnakeIdPattern, 'relation id must be snake_case'),
    label: z.string().max(120).optional(),
    description: z.string().optional(),
    from: z.string().min(1).max(80),
    to: z.string().min(1).max(80),
    cardinality: RelationCardinalitySchema,
    field: z.string().min(1).max(80).optional(),
    inverseField: z.string().min(1).max(80).optional(),
  })
  .strict()

const ActionDefSchema = z
  .object({
    id: z.string().min(1).max(120).regex(SnakeIdPattern, 'action id must be snake_case'),
    label: z.string().min(1).max(160),
    description: z.string().optional(),
    kind: ActionKindSchema,
    risk: RiskSchema,
    object: z.string().min(1).max(80),
    connector: z.literal('mock').default('mock'),
    projectScoped: z.boolean().optional(),
    params: z.array(PropertyDefSchema).default([]),
    apply: z.record(z.string(), z.unknown()).optional(),
  })
  .strict()

const PolicyRuleSchema = z
  .object({
    id: z.string().min(1).max(120).regex(SnakeIdPattern, 'policy rule id must be snake_case'),
    description: z.string().optional(),
    decision: DecisionSchema,
    reason: z.string().optional(),
    actions: z.array(z.string().min(1)).min(1).optional(),
    kinds: z.array(ActionKindSchema).min(1).optional(),
    risks: z.array(RiskSchema).min(1).optional(),
    riskAtLeast: RiskSchema.optional(),
    roles: z.array(z.string().min(1)).min(1).optional(),
    rolesExclude: z.array(z.string().min(1)).min(1).optional(),
  })
  .strict()

const PolicySetSchema = z
  .object({
    defaultDecision: DecisionSchema.default('deny'),
    rules: z.array(PolicyRuleSchema).default([]),
  })
  .strict()

const GlossaryTermSchema = z
  .object({
    term: z.string().min(1).max(120),
    aliases: z.array(z.string().min(1)).default([]),
    definition: z.string().min(1),
    object: z.string().min(1).max(80).optional(),
  })
  .strict()

const ManifestSchema = z
  .object({
    id: z.string().min(1).max(120).regex(DomainIdPattern, 'domain id must be kebab-case'),
    label: z.string().min(1).max(160),
    description: z.string().optional(),
    version: z.number().int().positive().default(1),
    status: z.enum(['draft', 'published']).default('draft'),
    owner: z.string().optional(),
    updatedAt: z.string().optional(),
  })
  .strict()

const BundleInputSchema = z
  .object({
    manifest: ManifestSchema,
    objects: z.array(ObjectDefSchema).min(1),
    relations: z.array(RelationDefSchema).default([]),
    actions: z.array(ActionDefSchema).min(1),
    policies: PolicySetSchema.default({ defaultDecision: 'allow', rules: [] }),
    glossary: z.array(GlossaryTermSchema).default([]),
  })
  .strict()

/* ------------------------------------------------------------------ */
/* input coercion                                                      */
/* ------------------------------------------------------------------ */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function coerceArray(value: unknown, keys: readonly string[]): unknown {
  if (Array.isArray(value)) return value
  if (isRecord(value)) {
    for (const key of keys) {
      const nested = value[key]
      if (Array.isArray(nested)) return nested
    }
  }
  return value
}

/**
 * Accept the normalized bundle (`{ manifest, objects, relations, actions,
 * policies, glossary }`) as returned by `getSchema`, and also tolerate raw
 * per-file wrappers such as `{ objects: [...] }` or `{ terms: [...] }`.
 */
export function coerceSchemaBundleInput(input: unknown): Record<string, unknown> {
  const record = isRecord(input) ? input : {}
  return {
    manifest: record.manifest,
    objects: coerceArray(record.objects, ['objects']),
    relations: coerceArray(record.relations, ['relations']),
    actions: coerceArray(record.actions, ['actions']),
    policies: record.policies,
    glossary: coerceArray(record.glossary, ['glossary', 'terms']),
  }
}

function formatZodErrors(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.map(String).join('.') : '(root)'
    return `${path}: ${issue.message}`
  })
}

/* ------------------------------------------------------------------ */
/* cross-reference validation                                          */
/* ------------------------------------------------------------------ */

const RESERVED_PROPERTY_NAMES = new Set(['id', 'projectId', 'createdAt', 'updatedAt'])
const SEARCH_PARAM_NAMES = new Set(['query', 'limit', 'projectId'])

function validateObjects(objects: OntologyObjectDef[], errors: string[]): Map<string, OntologyObjectDef> {
  const byId = new Map<string, OntologyObjectDef>()
  for (const [index, object] of objects.entries()) {
    if (byId.has(object.id)) errors.push(`objects[${index}]: duplicate object id "${object.id}"`)
    byId.set(object.id, object)
    const propertyNames = new Set<string>()
    for (const [propIndex, prop] of object.properties.entries()) {
      if (propertyNames.has(prop.name)) {
        errors.push(`objects[${index}].properties[${propIndex}]: duplicate property "${prop.name}" on ${object.id}`)
      }
      propertyNames.add(prop.name)
      if (RESERVED_PROPERTY_NAMES.has(prop.name)) {
        errors.push(`objects[${index}].properties[${propIndex}]: "${prop.name}" is an implicit ${object.id} property and must not be redeclared`)
      }
    }
  }
  for (const [index, object] of objects.entries()) {
    for (const [propIndex, prop] of object.properties.entries()) {
      if (prop.type === 'ref' && prop.ref && !byId.has(prop.ref)) {
        errors.push(`objects[${index}].properties[${propIndex}].ref: unknown object "${prop.ref}" on ${object.id}.${prop.name}`)
      }
    }
  }
  return byId
}

function relationProperty(
  objectsById: Map<string, OntologyObjectDef>,
  objectId: string,
  propertyName: string,
): OntologyPropertyDef | undefined {
  return objectsById.get(objectId)?.properties.find(property => property.name === propertyName)
}

function validateRelations(
  relations: OntologyRelationDef[],
  objectsById: Map<string, OntologyObjectDef>,
  errors: string[],
): void {
  const ids = new Set<string>()
  for (const [index, relation] of relations.entries()) {
    const where = `relations[${index}] (${relation.id})`
    if (ids.has(relation.id)) errors.push(`${where}: duplicate relation id "${relation.id}"`)
    ids.add(relation.id)
    const from = objectsById.get(relation.from)
    const to = objectsById.get(relation.to)
    if (!from) errors.push(`${where}.from: unknown object "${relation.from}"`)
    if (!to) errors.push(`${where}.to: unknown object "${relation.to}"`)

    const needsField = relation.cardinality === 'many-to-one' || relation.cardinality === 'one-to-one'
    const needsInverse = relation.cardinality === 'one-to-many'

    if (needsField && !relation.field) {
      errors.push(`${where}.field: ${relation.cardinality} relations must declare a \`field\` on the from object`)
    }
    if (needsInverse && !relation.inverseField) {
      errors.push(`${where}.inverseField: one-to-many relations must declare an \`inverseField\` on the to object`)
    }
    if (relation.cardinality === 'one-to-one' && relation.inverseField && relation.inverseField !== relation.field) {
      errors.push(`${where}.inverseField: one-to-one relations may only declare \`field\``)
    }

    if (relation.field && from) {
      const property = relationProperty(objectsById, relation.from, relation.field)
      if (!property) {
        errors.push(`${where}.field: ${relation.from} has no property "${relation.field}"`)
      } else if (property.type !== 'ref' || property.ref !== relation.to) {
        errors.push(`${where}.field: ${relation.from}.${relation.field} must be a ref property pointing at ${relation.to}`)
      }
    }

    if (relation.inverseField && to) {
      if (relation.inverseField === 'projectId') {
        if (!to.projectScoped) {
          errors.push(`${where}.inverseField: implicit projectId is only available on project-scoped objects (${to.id} is not)`)
        }
      } else {
        const property = relationProperty(objectsById, relation.to, relation.inverseField)
        if (!property) {
          errors.push(`${where}.inverseField: ${relation.to} has no property "${relation.inverseField}"`)
        } else if (property.type !== 'ref' || property.ref !== relation.from) {
          errors.push(`${where}.inverseField: ${relation.to}.${relation.inverseField} must be a ref property pointing at ${relation.from}`)
        }
      }
    }
  }
}

function validateActions(
  actions: OntologyActionDef[],
  objectsById: Map<string, OntologyObjectDef>,
  errors: string[],
): void {
  const ids = new Set<string>()
  for (const [index, action] of actions.entries()) {
    const where = `actions[${index}] (${action.id})`
    if (ids.has(action.id)) errors.push(`${where}: duplicate action id "${action.id}"`)
    ids.add(action.id)
    const target = objectsById.get(action.object)
    if (!target) {
      errors.push(`${where}.object: unknown object "${action.object}"`)
      continue
    }

    const paramNames = new Set<string>()
    for (const [paramIndex, param] of action.params.entries()) {
      if (paramNames.has(param.name)) {
        errors.push(`${where}.params[${paramIndex}]: duplicate param "${param.name}"`)
      }
      paramNames.add(param.name)
      if (param.type === 'ref' && param.ref && !objectsById.has(param.ref)) {
        errors.push(`${where}.params[${paramIndex}].ref: unknown object "${param.ref}"`)
      }
    }

    if (action.kind === 'create' || action.kind === 'update') {
      for (const param of action.params) {
        if (SEARCH_PARAM_NAMES.has(param.name)) continue
        if (param.name === 'id') continue
        const declared = target.properties.some(property => property.name === param.name)
        if (!declared) {
          errors.push(`${where}.params: "${param.name}" is not a property of ${target.id}`)
        }
      }
    }

    if (action.kind === 'create') {
      for (const property of target.properties) {
        if (!property.required) continue
        const param = action.params.find(candidate => candidate.name === property.name)
        const hasApplyValue = action.apply !== undefined && action.apply[property.name] !== undefined
        if (!param?.required && !hasApplyValue) {
          errors.push(`${where}.params: required ${target.id} property "${property.name}" must be a required action param`)
        }
      }
    }

    if (action.kind === 'update' || action.kind === 'delete') {
      const idParam = action.params.find(param => param.name === 'id')
      if (!idParam?.required) {
        errors.push(`${where}.params: ${action.kind} actions must declare a required "id" param`)
      }
    }

    if (action.apply) {
      for (const [key, value] of Object.entries(action.apply)) {
        const property = target.properties.find(candidate => candidate.name === key)
        if (!property) {
          errors.push(`${where}.apply: "${key}" is not a property of ${target.id}`)
          continue
        }
        if (property.type === 'enum' && property.enum && !property.enum.includes(String(value))) {
          errors.push(`${where}.apply: "${key}" value "${String(value)}" is not in enum [${property.enum.join(', ')}]`)
        }
      }
    }
  }
}

function validatePolicies(policies: OntologyPolicySet, actions: OntologyActionDef[], errors: string[]): void {
  const actionIds = new Set(actions.map(action => action.id))
  const ruleIds = new Set<string>()
  for (const [index, rule] of policies.rules.entries()) {
    const where = `policies.rules[${index}] (${rule.id})`
    if (ruleIds.has(rule.id)) errors.push(`${where}: duplicate policy rule id "${rule.id}"`)
    ruleIds.add(rule.id)
    for (const actionId of rule.actions ?? []) {
      if (actionId !== '*' && !actionIds.has(actionId)) {
        errors.push(`${where}.actions: unknown action "${actionId}"`)
      }
    }
  }
}

function validateGlossary(glossary: OntologyGlossaryTerm[], objectsById: Map<string, OntologyObjectDef>, errors: string[]): void {
  const terms = new Set<string>()
  const aliases = new Set<string>()
  for (const [index, entry] of glossary.entries()) {
    if (terms.has(entry.term)) errors.push(`glossary[${index}]: duplicate term "${entry.term}"`)
    terms.add(entry.term)
    for (const alias of entry.aliases) {
      if (aliases.has(alias)) errors.push(`glossary[${index}].aliases: duplicate alias "${alias}"`)
      aliases.add(alias)
    }
    if (entry.object && !objectsById.has(entry.object)) {
      errors.push(`glossary[${index}].object: unknown object "${entry.object}"`)
    }
  }
}

/* ------------------------------------------------------------------ */
/* public validation API                                               */
/* ------------------------------------------------------------------ */

export interface SchemaValidationResult {
  ok: boolean
  errors: string[]
  schema?: OntologySchemaBundle
}

/**
 * Validate a candidate domain schema bundle against the domain id and return
 * the normalized bundle. Never writes anything.
 */
export function validateSchemaBundle(input: unknown, expectedDomainId: string): SchemaValidationResult {
  const parsed = BundleInputSchema.safeParse(coerceSchemaBundleInput(input))
  if (!parsed.success) {
    return { ok: false, errors: formatZodErrors(parsed.error) }
  }

  const data = parsed.data
  const errors: string[] = []
  if (data.manifest.id !== expectedDomainId) {
    errors.push(`manifest.id: expected "${expectedDomainId}" but got "${data.manifest.id}"`)
  }

  const objectsById = validateObjects(data.objects as OntologyObjectDef[], errors)
  validateRelations(data.relations as OntologyRelationDef[], objectsById, errors)
  validateActions(data.actions as OntologyActionDef[], objectsById, errors)
  validatePolicies(data.policies as OntologyPolicySet, data.actions as OntologyActionDef[], errors)
  validateGlossary(data.glossary as OntologyGlossaryTerm[], objectsById, errors)

  if (errors.length > 0) return { ok: false, errors }

  const schema: OntologySchemaBundle = {
    manifest: {
      ...(data.manifest as OntologyManifest),
      version: data.manifest.version,
      status: data.manifest.status,
    },
    objects: data.objects.map(object => ({
      id: object.id,
      label: object.label,
      ...(object.description !== undefined ? { description: object.description } : {}),
      projectScoped: object.projectScoped,
      properties: object.properties.map(property => normalizeProperty(property)),
    })),
    relations: data.relations.map(relation => normalizeRelation(relation)),
    actions: data.actions.map((action) => {
      const target = objectsById.get(action.object)
      const projectScoped = action.projectScoped ?? target?.projectScoped ?? false
      return {
        id: action.id,
        label: action.label,
        ...(action.description !== undefined ? { description: action.description } : {}),
        kind: action.kind,
        risk: action.risk,
        object: action.object,
        connector: action.connector,
        projectScoped,
        params: action.params.map(param => normalizeProperty(param)),
        ...(action.apply !== undefined ? { apply: action.apply } : {}),
      } satisfies OntologyActionDef
    }),
    policies: {
      defaultDecision: data.policies.defaultDecision,
      rules: data.policies.rules.map(rule => normalizeRule(rule)),
    },
    glossary: data.glossary.map(entry => ({
      term: entry.term,
      aliases: entry.aliases,
      definition: entry.definition,
      ...(entry.object !== undefined ? { object: entry.object } : {}),
    })),
  }
  return { ok: true, errors: [], schema }
}

function normalizeProperty(property: OntologyPropertyDef): OntologyPropertyDef {
  return {
    name: property.name,
    type: property.type,
    ...(property.required !== undefined ? { required: property.required } : {}),
    ...(property.enum !== undefined ? { enum: [...property.enum] } : {}),
    ...(property.ref !== undefined ? { ref: property.ref } : {}),
    ...(property.description !== undefined ? { description: property.description } : {}),
  }
}

function normalizeRelation(relation: OntologyRelationDef): OntologyRelationDef {
  return {
    id: relation.id,
    ...(relation.label !== undefined ? { label: relation.label } : {}),
    ...(relation.description !== undefined ? { description: relation.description } : {}),
    from: relation.from,
    to: relation.to,
    cardinality: relation.cardinality as OntologyRelationCardinality,
    ...(relation.field !== undefined ? { field: relation.field } : {}),
    ...(relation.inverseField !== undefined ? { inverseField: relation.inverseField } : {}),
  }
}

function normalizeRule(rule: OntologyPolicyRule): OntologyPolicyRule {
  return {
    id: rule.id,
    ...(rule.description !== undefined ? { description: rule.description } : {}),
    decision: rule.decision,
    ...(rule.reason !== undefined ? { reason: rule.reason } : {}),
    ...(rule.actions !== undefined ? { actions: [...rule.actions] } : {}),
    ...(rule.kinds !== undefined ? { kinds: [...rule.kinds] as OntologyActionKind[] } : {}),
    ...(rule.risks !== undefined ? { risks: [...rule.risks] } : {}),
    ...(rule.riskAtLeast !== undefined ? { riskAtLeast: rule.riskAtLeast } : {}),
    ...(rule.roles !== undefined ? { roles: [...rule.roles] } : {}),
    ...(rule.rolesExclude !== undefined ? { rolesExclude: [...rule.rolesExclude] } : {}),
  }
}

/* ------------------------------------------------------------------ */
/* schema helpers used by the runtime                                  */
/* ------------------------------------------------------------------ */

export function findObjectDef(schema: OntologySchemaBundle, objectId: string): OntologyObjectDef | undefined {
  return schema.objects.find(object => object.id === objectId)
}

export function findActionDef(schema: OntologySchemaBundle, actionId: string): OntologyActionDef | undefined {
  return schema.actions.find(action => action.id === actionId)
}

const RISK_ORDER: Record<string, number> = { low: 0, medium: 1, high: 2, critical: 3 }

export function riskRank(risk: string): number {
  return RISK_ORDER[risk] ?? Number.NaN
}

/** Runtime parameter validator generated from an action's declared params. */
export function buildActionParamsSchema(action: OntologyActionDef): z.ZodType<Record<string, unknown>> {
  const shape: Record<string, z.ZodTypeAny> = {}
  for (const param of action.params) {
    let schema: z.ZodTypeAny
    switch (param.type) {
      case 'number':
        schema = z.number().finite()
        break
      case 'boolean':
        schema = z.boolean()
        break
      case 'enum':
        schema = z.enum([...(param.enum ?? [])] as [string, ...string[]])
        break
      case 'ref':
        schema = z.string().min(1)
        break
      case 'date':
        schema = z.string().min(1)
        break
      case 'string':
      default:
        schema = z.string()
        break
    }
    shape[param.name] = param.required ? schema : schema.optional()
  }
  return z.object(shape).strict() as unknown as z.ZodType<Record<string, unknown>>
}

/**
 * Validate one instance payload against its object definition.
 * @param object - object definition from the runtime schema.
 * @param data - instance properties supplied by an import.
 * @returns human-readable problems; empty when the payload is valid.
 */
export function validateInstanceData(object: OntologyObjectDef, data: Record<string, unknown>): string[] {
  const errors: string[] = []
  for (const property of object.properties) {
    const value = data[property.name]
    if (value === undefined || value === null) {
      if (property.required === true) errors.push(`${object.id}.${property.name} 必填`)
      continue
    }
    if (property.type === 'string' && typeof value !== 'string') {
      errors.push(`${object.id}.${property.name} 必须是字符串`)
    } else if (property.type === 'number' && (typeof value !== 'number' || Number.isNaN(value))) {
      errors.push(`${object.id}.${property.name} 必须是数字`)
    } else if (property.type === 'boolean' && typeof value !== 'boolean') {
      errors.push(`${object.id}.${property.name} 必须是布尔值`)
    } else if (property.type === 'date' && (typeof value !== 'string' || Number.isNaN(Date.parse(value)))) {
      errors.push(`${object.id}.${property.name} 必须是日期`)
    } else if (property.type === 'enum' && (typeof value !== 'string' || !(property.enum ?? []).includes(value))) {
      errors.push(`${object.id}.${property.name} 必须是 ${(property.enum ?? []).join('/')} 之一`)
    } else if (property.type === 'ref' && (typeof value !== 'string' || value === '')) {
      errors.push(`${object.id}.${property.name} 必须是引用 ID`)
    }
  }
  return errors
}

export function formatZodErrorList(error: z.ZodError): string[] {
  return formatZodErrors(error)
}
