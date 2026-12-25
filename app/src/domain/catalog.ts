export type Unit = 'adet' | 'panel' | 'kg' | 'm' | 'm2' | 'paket'

export type ItemKind = 'raw' | 'semi' | 'finished' | 'kit'

export type Product = {
  id: string
  code: string
  name: string
  kind: ItemKind
  unit: Unit
  category?: string
  purchasePrice?: number
  salePrice?: number
  minStock?: number
  photo?: string
  active?: boolean
}

export type Variant = {
  id: string
  productId: string
  sku: string
  label: string
  attributes: Record<string, string>
}

export type KitComponent = {
  kitVariantId: string
  componentVariantId: string
  quantity: number
}

const normalize = (value: string) => value.trim().toLocaleLowerCase('tr-TR')

/**
 * Ensures each variant SKU is unique so two colors/sizes of the same model never share stock.
 */
export function addVariant(
  variants: Variant[],
  input: Omit<Variant, 'id'>,
): { variants: Variant[]; variant?: Variant; error?: string } {
  const sku = input.sku.trim()
  const label = input.label.trim()
  if (!sku) return { variants, error: 'Varyant kodu (SKU) zorunludur.' }
  if (!label) return { variants, error: 'Varyant adı zorunludur.' }
  if (variants.some(item => normalize(item.sku) === normalize(sku))) {
    return { variants, error: 'Bu varyant kodu (SKU) zaten kayıtlı.' }
  }
  const variant: Variant = {
    ...input,
    id: `var-${normalize(sku)}`,
    sku,
    label,
  }
  return { variants: [...variants, variant], variant }
}

/**
 * Validates kit component definitions: positive quantities, no self-reference, no duplicate component.
 */
export function validateKitComponents(
  kitVariantId: string,
  components: KitComponent[],
  knownVariantIds: Set<string>,
): { valid: boolean; errors: string[] } {
  const errors: string[] = []
  if (components.length === 0) {
    errors.push('Takım en az bir parça içermelidir.')
    return { valid: false, errors }
  }

  const seen = new Set<string>()
  for (const line of components) {
    if (line.kitVariantId !== kitVariantId) {
      errors.push('Takım kimliği eşleşmiyor.')
    }
    if (line.componentVariantId === kitVariantId) {
      errors.push('Bir takım kendi kendisini parça olarak içeremez.')
    }
    if (!knownVariantIds.has(line.componentVariantId)) {
      errors.push(`Bilinmeyen parça varyantı: ${line.componentVariantId}`)
    }
    if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
      errors.push(`Geçersiz parça miktarı: ${line.componentVariantId}`)
    }
    if (seen.has(line.componentVariantId)) {
      errors.push(`Mükerrer parça: ${line.componentVariantId}`)
    }
    seen.add(line.componentVariantId)
  }

  return { valid: errors.length === 0, errors }
}

/**
 * Calculates total component quantities needed for a requested number of kits.
 */
export function expandKitRequirements(
  kitQuantity: number,
  components: KitComponent[],
): Map<string, number> {
  if (!Number.isInteger(kitQuantity) || kitQuantity <= 0) {
    throw new Error('Takım adedi pozitif tam sayı olmalıdır.')
  }
  const totals = new Map<string, number>()
  for (const line of components) {
    totals.set(
      line.componentVariantId,
      (totals.get(line.componentVariantId) ?? 0) + line.quantity * kitQuantity,
    )
  }
  return totals
}
