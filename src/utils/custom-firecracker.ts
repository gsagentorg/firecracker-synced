import type {FirecrackerDefinition} from '../model.ts'

export const FIRECRACKER_LIMITS = {
    volume: {min: 0.1, max: 5_000_000},
    density: {min: 0.01, max: 30},
    tntEquivalent: {min: 0, max: 1_000_000}
} as const

export interface CustomFirecrackerDraft {
    name: string
    image: string
    volume: number
    density: number
    tntEquivalent: number
}

export interface ValidationResult {
    valid: boolean
    message?: string
}

const DATA_IMAGE_PATTERN = /^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i

export function clampValue(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value))
}

/** 质量（kg）= 体积（cm³）× 密度（g/cm³）/ 1000 */
export function firecrackerMassKg(volume: number, density: number): number {
    return volume * density / 1000
}

/** 以 1000 cm³ 为基准按体积立方根缩放显示尺寸。 */
export function firecrackerScale(volume: number): number {
    if (!Number.isFinite(volume) || volume <= 0) {
        return 0.55
    }
    return clampValue(Math.cbrt(volume / 1000), 0.55, 2.2)
}

/** 以 0.1 kg TNT 为基准按 0.3 次幂映射爆炸强度，限制在 0.45×～4×。 */
export function firecrackerIntensity(tntEquivalent: number): number {
    const tnt = Number.isFinite(tntEquivalent) ? Math.max(0, tntEquivalent) : 0
    return clampValue(Math.pow(tnt / 0.1, 0.3), 0.45, 4)
}

export function formatMetric(value: number): string {
    if (!Number.isFinite(value)) {
        return '—'
    }
    if (value === 0) {
        return '0'
    }
    if (Math.abs(value) >= 10_000) {
        return value.toLocaleString('zh-CN', {maximumFractionDigits: 0})
    }
    if (Math.abs(value) >= 100) {
        return value.toFixed(1).replace(/\.0$/, '')
    }
    if (Math.abs(value) >= 1) {
        return value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
    }
    return value.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')
}

function isAllowedDraftImage(image: string): boolean {
    return image === '' || DATA_IMAGE_PATTERN.test(image)
}

function inRange(value: unknown, min: number, max: number): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

export function validateCustomFirecrackerDraft(draft: CustomFirecrackerDraft): ValidationResult {
    const name = typeof draft.name === 'string' ? draft.name.trim() : ''
    if (!name) {
        return {valid: false, message: '请填写鞭炮名称'}
    }
    if (name.length > 24) {
        return {valid: false, message: '名称不能超过 24 个字符'}
    }
    if (typeof draft.image !== 'string' || !isAllowedDraftImage(draft.image)) {
        return {valid: false, message: '外观图片格式不受支持'}
    }
    if (!inRange(draft.volume, FIRECRACKER_LIMITS.volume.min, FIRECRACKER_LIMITS.volume.max)) {
        return {valid: false, message: `体积需在 ${FIRECRACKER_LIMITS.volume.min}～${FIRECRACKER_LIMITS.volume.max} cm³ 之间`}
    }
    if (!inRange(draft.density, FIRECRACKER_LIMITS.density.min, FIRECRACKER_LIMITS.density.max)) {
        return {valid: false, message: `密度需在 ${FIRECRACKER_LIMITS.density.min}～${FIRECRACKER_LIMITS.density.max} g/cm³ 之间`}
    }
    if (!inRange(draft.tntEquivalent, FIRECRACKER_LIMITS.tntEquivalent.min, FIRECRACKER_LIMITS.tntEquivalent.max)) {
        return {valid: false, message: `TNT 当量需在 ${FIRECRACKER_LIMITS.tntEquivalent.min}～${FIRECRACKER_LIMITS.tntEquivalent.max} kg 之间`}
    }
    return {valid: true}
}

/** 读取 localStorage 时逐项校验并丢弃损坏/不安全的条目。 */
export function sanitizeStoredDefinition(raw: unknown): FirecrackerDefinition | null {
    if (!raw || typeof raw !== 'object') {
        return null
    }
    const candidate = raw as Partial<FirecrackerDefinition>
    if (typeof candidate.id !== 'string' || !candidate.id.startsWith('custom-') || candidate.id.length > 80) {
        return null
    }
    const validation = validateCustomFirecrackerDraft(candidate as CustomFirecrackerDraft)
    if (!validation.valid) {
        return null
    }
    return {
        id: candidate.id,
        name: (candidate.name as string).trim(),
        image: candidate.image as string,
        volume: candidate.volume as number,
        density: candidate.density as number,
        tntEquivalent: candidate.tntEquivalent as number
    }
}
