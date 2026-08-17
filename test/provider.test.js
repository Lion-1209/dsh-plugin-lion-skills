import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { parseSkillFile, name as pluginName } from '../index.js'

const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const EXPECTED_SKILLS = [
  'clarifying-questions',
  'code-review',
  'commit-message',
  'debugging',
  'error-handling',
  'naming',
  'onboarding-unknown-codebase',
  'spec-writing',
  'task-breakdown',
  'testing',
  'verify-and-fix',
]

async function listCandidates() {
  const { apply } = await import('../index.js')
  const registrations = []
  const ctx = {
    skills: {
      registerProvider(create) {
        registrations.push(create({ signal: new AbortController().signal, invalidate() {} }))
        return () => {}
      },
    },
  }
  apply(ctx)
  assert.equal(registrations.length, 1, 'apply registers exactly one provider')
  const provider = registrations[0]
  assert.equal(provider.name, pluginName)
  return provider.list({})
}

test('list() returns the eleven bundled skills with valid catalog fields', async () => {
  const candidates = await listCandidates()
  assert.deepEqual(candidates.map(candidate => candidate.name), EXPECTED_SKILLS)
  for (const candidate of candidates) {
    assert.match(candidate.name, SKILL_NAME)
    assert.ok(candidate.description.length > 0)
    assert.deepEqual(candidate.invocation, { modelInvocable: true, userInvocable: true })
    assert.equal(candidate.source, 'bundled')
    assert.equal(candidate.provider, pluginName)
    assert.equal(candidate.rank, 600)
    assert.equal(candidate.resourceBase.kind, 'directory')
    assert.ok(existsSync(candidate.resourceBase.path), `${candidate.name} resource base exists`)
    assert.ok(existsSync(join(candidate.resourceBase.path, 'SKILL.md')))
  }
})

test('get() loads a full definition whose content carries the markdown body', async () => {
  const candidates = await listCandidates()
  const target = candidates.find(candidate => candidate.name === 'commit-message')
  assert.notEqual(target, undefined)
  const provider = await providerOf()
  const definition = await provider.get(target, {})
  assert.notEqual(definition, undefined)
  assert.equal(definition.name, 'commit-message')
  assert.ok(definition.content.includes('# Commit Message'))
  assert.ok(definition.content.length > 200)
  assert.equal(definition.path, target.path)
})

async function providerOf() {
  const { apply } = await import('../index.js')
  let provider
  const ctx = {
    skills: {
      registerProvider(create) {
        provider = create({ signal: new AbortController().signal, invalidate() {} })
        return () => {}
      },
    },
  }
  apply(ctx)
  return provider
}

test('get() returns undefined for a candidate whose file disappeared', async () => {
  const provider = await providerOf()
  const definition = await provider.get(
    { locator: { directory: 'gone', path: join('definitely', 'missing', 'SKILL.md') } },
    {},
  )
  assert.equal(definition, undefined)
})

test('parseSkillFile accepts name, description, whenToUse, and extra metadata', () => {
  const parsed = parseSkillFile(
    '---\nname: demo-skill\ndescription: A demo.\nwhenToUse: When demonstrating.\nversion: 3\n---\n\n# Demo\n\nBody.\n',
    'demo/SKILL.md',
  )
  assert.equal(parsed.name, 'demo-skill')
  assert.equal(parsed.description, 'A demo.')
  assert.equal(parsed.whenToUse, 'When demonstrating.')
  assert.deepEqual(parsed.metadata, { version: 3 })
  assert.equal(parsed.content, '\n# Demo\n\nBody.\n')
})

test('parseSkillFile rejects malformed frontmatter loudly', () => {
  const cases = [
    ['# Heading\n\nNo frontmatter.', 'missing opening fence'],
    ['---\nname: demo\ndescription: A demo.\n', 'missing closing fence'],
    ['---\nname: Demo\ndescription: A demo.\n---\nBody\n', 'non-kebab-case name'],
    ['---\nname: demo\ndescription: ""\n---\nBody\n', 'empty description'],
    ['---\n- one\n- two\n---\nBody\n', 'non-mapping frontmatter'],
  ]
  for (const [raw, why] of cases) {
    assert.throws(() => parseSkillFile(raw, why), Error, `must reject: ${why}`)
  }
})
