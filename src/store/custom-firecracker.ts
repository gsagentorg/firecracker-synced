import {computed, ref, watch} from 'vue'
import {defineStore} from 'pinia'
import type {FirecrackerDefinition} from '../model.ts'
import c4Image from '../assets/custom-c4.svg'
import gasCanisterImage from '../assets/custom-gas-canister.svg'
import {
    sanitizeStoredDefinition,
    validateCustomFirecrackerDraft,
    type CustomFirecrackerDraft
} from '../utils/custom-firecracker.ts'

export const CLASSIC_FIRECRACKER_ID = 'classic'

const STORAGE_KEY = 'firecracker.custom.v1'
const ACTIVE_KEY = 'firecracker.active.v1'

const BUILTIN_PRESETS: ReadonlyArray<FirecrackerDefinition> = [
    {
        id: 'preset-c4',
        name: 'C4 炸药块',
        image: c4Image,
        volume: 1000,
        density: 1.6,
        tntEquivalent: 2.14,
        builtin: true
    },
    {
        id: 'preset-gas-canister',
        name: '煤气罐',
        image: gasCanisterImage,
        volume: 35500,
        density: 0.51,
        tntEquivalent: 165,
        builtin: true
    }
]

function readStorage(key: string): string | null {
    try {
        return typeof localStorage === 'undefined' ? null : localStorage.getItem(key)
    } catch {
        return null
    }
}

function loadCustomDefinitions(): Array<FirecrackerDefinition> {
    const raw = readStorage(STORAGE_KEY)
    if (!raw) {
        return []
    }
    try {
        const parsed = JSON.parse(raw) as unknown
        if (!Array.isArray(parsed)) {
            return []
        }
        return parsed
            .map(sanitizeStoredDefinition)
            .filter((definition): definition is FirecrackerDefinition => definition !== null)
    } catch {
        return []
    }
}

function newCustomId(): string {
    const suffix = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`
    return `custom-${suffix}`
}

const useCustomFirecrackerStore = defineStore('custom-firecracker', () => {
    const customDefinitions = ref<Array<FirecrackerDefinition>>(loadCustomDefinitions())
    const activeId = ref<string>(readStorage(ACTIVE_KEY) || CLASSIC_FIRECRACKER_ID)
    const storageError = ref('')

    const allDefinitions = computed<Array<FirecrackerDefinition>>(() => [
        ...BUILTIN_PRESETS,
        ...customDefinitions.value
    ])

    /** null 表示传统鞭炮（默认外观）。 */
    const activeDefinition = computed<FirecrackerDefinition | null>(() => {
        if (activeId.value === CLASSIC_FIRECRACKER_ID) {
            return null
        }
        return allDefinitions.value.find(definition => definition.id === activeId.value) ?? null
    })

    watch(customDefinitions, (definitions) => {
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(definitions))
            }
            storageError.value = ''
        } catch {
            storageError.value = '自定义鞭炮保存失败：浏览器本地存储不可用或空间不足'
        }
    }, {deep: true})

    watch(activeId, (id) => {
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(ACTIVE_KEY, id)
            }
        } catch {
            // 仅影响下次打开时的选中项，不打断本次使用
        }
    })

    watch(allDefinitions, (definitions) => {
        if (activeId.value !== CLASSIC_FIRECRACKER_ID && !definitions.some(definition => definition.id === activeId.value)) {
            activeId.value = CLASSIC_FIRECRACKER_ID
        }
    }, {immediate: true})

    function selectDefinition(id: string): boolean {
        if (id === CLASSIC_FIRECRACKER_ID || allDefinitions.value.some(definition => definition.id === id)) {
            activeId.value = id
            return true
        }
        return false
    }

    function addDefinition(draft: CustomFirecrackerDraft): FirecrackerDefinition {
        const validation = validateCustomFirecrackerDraft(draft)
        if (!validation.valid) {
            throw new Error(validation.message || '自定义鞭炮参数无效')
        }
        const definition: FirecrackerDefinition = {
            id: newCustomId(),
            name: draft.name.trim(),
            image: draft.image,
            volume: draft.volume,
            density: draft.density,
            tntEquivalent: draft.tntEquivalent
        }
        customDefinitions.value = [...customDefinitions.value, definition]
        return definition
    }

    function updateDefinition(id: string, draft: CustomFirecrackerDraft): FirecrackerDefinition {
        const index = customDefinitions.value.findIndex(definition => definition.id === id)
        if (index === -1) {
            throw new Error('只有自定义鞭炮可以编辑')
        }
        const validation = validateCustomFirecrackerDraft(draft)
        if (!validation.valid) {
            throw new Error(validation.message || '自定义鞭炮参数无效')
        }
        const updated: FirecrackerDefinition = {
            id,
            name: draft.name.trim(),
            image: draft.image,
            volume: draft.volume,
            density: draft.density,
            tntEquivalent: draft.tntEquivalent
        }
        const next = customDefinitions.value.slice()
        next[index] = updated
        customDefinitions.value = next
        return updated
    }

    function removeDefinition(id: string): void {
        customDefinitions.value = customDefinitions.value.filter(definition => definition.id !== id)
        if (activeId.value === id) {
            activeId.value = CLASSIC_FIRECRACKER_ID
        }
    }

    return {
        allDefinitions,
        activeId,
        activeDefinition,
        storageError,
        selectDefinition,
        addDefinition,
        updateDefinition,
        removeDefinition
    }
})

export default useCustomFirecrackerStore
