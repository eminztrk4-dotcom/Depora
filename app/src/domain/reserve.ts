// Yalnızca adet bazlı önizleme. Kalıcı rezervasyon veritabanında yapılır.
export function reserve(eligible: number, reserved: number, requested: number) {
  if (![eligible, reserved, requested].every(Number.isSafeInteger) ||
      reserved < 0 || eligible < reserved || requested <= 0) {
    throw new RangeError('Stok veya talep adedi geçersiz.')
  }
  const allocated = Math.min(eligible - reserved, requested)
  return { allocated, shortage: requested - allocated }
}
