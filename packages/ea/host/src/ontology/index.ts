/**
 * @ea/host ontology runtime — public entry point (docs/CONTRACTS.md §3).
 *
 * Host core only needs `createOntologyRuntime` plus (optionally) the contract
 * types. The remaining exports are additive helpers used by tests and the
 * admin UI bridge.
 */
export { createOntologyRuntime, hashParams } from './runtime.ts';
export {
  buildActionParamsSchema,
  coerceSchemaBundleInput,
  findActionDef,
  findObjectDef,
  riskRank,
  validateSchemaBundle,
  type SchemaValidationResult,
} from './schema.ts';
export { parseYaml, parseYamlMapping, YamlParseError } from './yaml.ts';
export { evaluatePolicy, resolveActionProject, actorRole, type PolicyEvaluation } from './policy.ts';
export { ConnectorError, executeMockConnector, type ConnectorContext, type ConnectorExecution, type ConnectorErrorCode } from './connectors.ts';
export {
  DEFAULT_SEARCH_LIMIT,
  MAX_SEARCH_LIMIT,
  OntologyInstanceStore,
  clampSearchLimit,
  createInstanceId,
  parseInstanceRecord,
  toInstanceView,
} from './instances.ts';
export {
  SOURCE_FILES,
  isValidDomainId,
  listSourceDomainIds,
  loadDomainSource,
  loadDraftSchema,
  loadPublishedSchema,
  loadRuntimeSchema,
  peekSourceManifest,
  publishedVersions,
  readSeedContent,
  resolveOntologyRoot,
  type LoadedDomainSource,
  type SourceFileName,
} from './loader.ts';
export {
  domainDataDir,
  instancesFilePath,
  listVersionNumbers,
  readCurrentPointer,
  versionDir,
  type CurrentPointer,
} from './storage.ts';
export {
  OntologyDomainNotFoundError,
  OntologyTypeNotFoundError,
  OntologyValidationError,
  type CreateOntologyRuntimeOptions,
  type OntologyActionDef,
  type OntologyActionKind,
  type OntologyActor,
  type OntologyConnectorKind,
  type OntologyDecision,
  type OntologyExecuteInput,
  type OntologyExecuteResult,
  type OntologyGlossaryTerm,
  type OntologyInstanceRecord,
  type OntologyInstanceView,
  type OntologyManifest,
  type OntologyObjectDef,
  type OntologyPolicyDecision,
  type OntologyPolicyRule,
  type OntologyPolicySet,
  type OntologyPropertyDef,
  type OntologyPropertyType,
  type OntologyReceipt,
  type OntologyRelationCardinality,
  type OntologyRelationDef,
  type OntologyRuntime,
  type OntologyRuntimeExtras,
  type OntologyRuntimeFull,
  type OntologySchemaBundle,
} from './types.ts';
