/** Fixed large-slot looks and compact-row alternation. */
import { describe, expect, it } from 'vitest'
import { botAvatarListColor, botAvatarListShape, botShortcutLook } from '../src/client/components/BotAvatar.tsx'

describe('Bot avatar rules', () => {
  it('keeps the three large shortcut slots on fixed distinct looks', () => {
    expect([0, 1, 2].map(index => botShortcutLook(index))).toEqual([
      { color: '#2ee59d', shape: 'circle' },
      { color: '#7b61ff', shape: 'square' },
      { color: '#3d8bff', shape: 'circle' },
    ])
    expect(new Set([0, 1, 2].map(index => botShortcutLook(index).color)).size).toBe(3)
  })

  it('changes color and shape from the previous compact row', () => {
    const seed = 'PRD需求分析师'
    const color = botAvatarListColor(seed, undefined)
    const shape = botAvatarListShape(seed, undefined)
    expect(botAvatarListColor(seed, color)).not.toBe(color)
    expect(botAvatarListShape(seed, shape)).not.toBe(shape)
  })
})
