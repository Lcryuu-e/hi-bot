/**
 * Build the on-demand organization directory returned by the org_directory
 * tool. Team is presented as a department; properties are read from either a
 * flattened instance view or a raw record's data.
 */

interface OrgRow {
  id?: unknown
  type?: unknown
  data?: Record<string, unknown>
  [key: string]: unknown
}

export interface OrgDirectoryPerson {
  id: string
  name: string
  title: string
  departmentId: string
  departmentName: string
  managerId: string
  managerName: string
  responsibilities: string
  email: string
  status: string
}

export interface OrgDirectoryDepartment {
  id: string
  name: string
  parentId: string
  parentName: string
  leadName: string
  focus: string
  memberCount: number
}

export interface OrgDirectory {
  departments: OrgDirectoryDepartment[]
  employees: OrgDirectoryPerson[]
  totalEmployees: number
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** Read a property from a flattened view, falling back to a raw record's data. */
function prop(row: OrgRow, key: string): string {
  const direct = row[key]
  if (typeof direct === 'string') return direct
  const data = row.data
  return data !== undefined ? text(data[key]) : ''
}

function includes(haystack: string, needle: string): boolean {
  return haystack.toLocaleLowerCase().includes(needle.toLocaleLowerCase())
}

/** Compose the department/employee directory, optionally filtered. */
export function buildOrgDirectory(
  teams: readonly unknown[],
  employees: readonly unknown[],
  options: { department?: string; query?: string; includeInactive?: boolean } = {},
): OrgDirectory {
  const teamRows = teams as OrgRow[]
  const employeeRows = employees as OrgRow[]
  const teamNames = new Map(teamRows.map(team => [String(team.id), prop(team, 'name')]))
  const employeeNames = new Map(employeeRows.map(employee => [String(employee.id), prop(employee, 'name')]))
  const departmentFilter = (options.department ?? '').trim()
  const query = (options.query ?? '').trim()
  const includeInactive = options.includeInactive === true

  const departments: OrgDirectoryDepartment[] = teamRows
    .filter((team) => departmentFilter === ''
      || includes(String(team.id), departmentFilter)
      || includes(prop(team, 'name'), departmentFilter))
    .map((team) => {
      const id = String(team.id)
      return {
        id,
        name: prop(team, 'name') || id,
        parentId: prop(team, 'parentId'),
        parentName: teamNames.get(prop(team, 'parentId')) ?? '',
        leadName: employeeNames.get(prop(team, 'leadId')) ?? '',
        focus: prop(team, 'focus'),
        memberCount: employeeRows.filter(employee => prop(employee, 'teamId') === id).length,
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))

  const people: OrgDirectoryPerson[] = employeeRows
    .map((employee) => {
      const id = String(employee.id)
      const departmentId = prop(employee, 'teamId')
      return {
        id,
        name: prop(employee, 'name') || id,
        title: prop(employee, 'title'),
        departmentId,
        departmentName: teamNames.get(departmentId) ?? '',
        managerId: prop(employee, 'managerId'),
        managerName: employeeNames.get(prop(employee, 'managerId')) ?? '',
        responsibilities: prop(employee, 'responsibilities'),
        email: prop(employee, 'email'),
        status: prop(employee, 'status') || 'active',
      }
    })
    .filter((person) => {
      if (!includeInactive && (person.status === 'left' || person.status === '离职')) return false
      if (departmentFilter !== ''
        && !includes(person.departmentId, departmentFilter)
        && !includes(person.departmentName, departmentFilter)) return false
      if (query === '') return true
      return includes(person.name, query)
        || includes(person.title, query)
        || includes(person.responsibilities, query)
        || includes(person.email, query)
        || includes(person.departmentName, query)
    })
    .sort((a, b) => a.departmentName.localeCompare(b.departmentName) || a.name.localeCompare(b.name))

  return { departments, employees: people, totalEmployees: people.length }
}
