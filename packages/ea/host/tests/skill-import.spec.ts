import { describe, expect, it } from 'vitest'
import { parseGithubUrl } from '../src/services/skill-import.ts'

describe('GitHub skill URL parser', () => {
  it('parses a skill directory URL', () => {
    expect(parseGithubUrl('https://github.com/owner/repo/tree/main/skills/foo')).toMatchObject({
      repo: 'owner/repo', ref: 'main', path: 'skills/foo', kind: 'directory',
    })
  })

  it('parses a SKILL.md URL and preserves its ref', () => {
    expect(parseGithubUrl('https://github.com/owner/repo/blob/dev/skills/foo/SKILL.md')).toMatchObject({
      repo: 'owner/repo', ref: 'dev', path: 'skills/foo/SKILL.md', kind: 'file',
    })
  })

  it('parses raw content URLs', () => {
    expect(parseGithubUrl('https://raw.githubusercontent.com/owner/repo/main/SKILL.md')).toMatchObject({
      repo: 'owner/repo', ref: 'main', path: 'SKILL.md', kind: 'file',
    })
  })

  it('rejects non-GitHub hosts and plain HTTP', () => {
    expect(() => parseGithubUrl('https://example.com/owner/repo')).toThrow('只支持')
    expect(() => parseGithubUrl('http://github.com/owner/repo')).toThrow('HTTPS')
  })
})
