import { describe, expect, it } from 'vitest'
import { buildOrgDirectory } from '../src/services/org-directory.ts'

const teams = [
  { id: 'team_delivery', type: 'Team', name: '交付中心', focus: '项目交付', leadId: 'emp_li' },
  { id: 'team_growth', type: 'Team', name: '增长组', focus: '客户经营', leadId: 'emp_wang' },
]

const employees = [
  { id: 'emp_li', type: 'Employee', name: '李维', title: '交付总监', responsibilities: '交付体系与重大项目', teamId: 'team_delivery', email: 'li@example.com', status: 'active' },
  { id: 'emp_zhao', type: 'Employee', name: '赵宁', title: '项目经理', responsibilities: '项目计划与风险', teamId: 'team_delivery', managerId: 'emp_li', email: 'zhao@example.com', status: 'active' },
  { id: 'emp_wang', type: 'Employee', name: '王敏', title: '客户负责人', responsibilities: '客户关系与商机', teamId: 'team_growth', email: 'wang@example.com', status: 'active' },
  { id: 'emp_old', type: 'Employee', name: '离职同事', title: '顾问', teamId: 'team_growth', status: 'left' },
]

describe('org directory', () => {
  it('resolves departments, managers and responsibilities', () => {
    const directory = buildOrgDirectory(teams, employees)
    expect(directory.totalEmployees).toBe(3)
    expect(directory.departments.map(department => department.name)).toEqual(['交付中心', '增长组'])
    expect(directory.departments[0]?.memberCount).toBe(2)
    const zhao = directory.employees.find(person => person.id === 'emp_zhao')
    expect(zhao?.departmentName).toBe('交付中心')
    expect(zhao?.managerName).toBe('李维')
    expect(zhao?.responsibilities).toBe('项目计划与风险')
  })

  it('filters by department and by duty keywords', () => {
    const delivery = buildOrgDirectory(teams, employees, { department: '交付' })
    expect(delivery.employees.map(person => person.name).sort()).toEqual(['李维', '赵宁'])

    const byDuty = buildOrgDirectory(teams, employees, { query: '商机' })
    expect(byDuty.employees.map(person => person.name)).toEqual(['王敏'])
  })

  it('can include inactive employees and reads raw data records', () => {
    const withInactive = buildOrgDirectory(teams, employees, { includeInactive: true })
    expect(withInactive.totalEmployees).toBe(4)

    const raw = [{ id: 'team_x', type: 'Team', data: { name: '外部协作' } }]
    const people = [{ id: 'emp_x', type: 'Employee', data: { name: '外部同学', teamId: 'team_x', responsibilities: '外包支持' } }]
    const directory = buildOrgDirectory(raw, people)
    expect(directory.employees[0]?.departmentName).toBe('外部协作')
    expect(directory.employees[0]?.responsibilities).toBe('外包支持')
  })
})
