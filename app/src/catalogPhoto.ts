export async function catalogPhoto(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024)
    throw new Error('En fazla 10 MB JPEG, PNG veya WebP fotoğraf seçin.')
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('Fotoğraf okunamadı. Farklı bir dosya seçin.')
  })
  try {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Fotoğraf işlenemedi.')
    for (const limit of [640, 480, 320, 200]) {
      const scale = Math.min(1, limit / Math.max(image.width, image.height))
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      const result = canvas.toDataURL('image/jpeg', 0.8)
      if (result.startsWith('data:image/jpeg;base64,') && result.length <= 100000) return result
    }
    throw new Error('Fotoğraf küçültülemedi.')
  } finally {
    image.close()
  }
}
