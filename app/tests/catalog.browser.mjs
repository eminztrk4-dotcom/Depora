import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import assert from 'node:assert/strict'

const server = await createServer({ server: { host: '127.0.0.1', port: 0 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'msedge', headless: true })
  for (const width of [320, 360, 768, 1366]) {
    const page = await browser.newPage({
      viewport: { width, height: 800 }, isMobile: width < 768, hasTouch: width < 768,
    })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(5000)
    const button = (name, scope = page) => scope.getByRole('button', { name, exact: true }).click()
    const field = name => page.locator('[name="' + name + '"]')
    const fits = async () => assert.ok(await page.evaluate(() =>
      document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll('.catalog input,.catalog button,.catalog select')].every(el =>
        el.getBoundingClientRect().right <= innerWidth + 1)), 'Overflow at ' + width)
    await page.goto(server.resolvedUrls.local[0])
    await page.getByText('Örnek firmayı keşfet', { exact: false }).click()
    await button('Ürün ve varyantlar')
    await button('Yeni ürün')
    for (const [key, value] of Object.entries({code:'D1', name:'Deneme', category:'Mutfak',
      purchasePrice:'100.25', salePrice:'125.75', minStock:'3', sku0:'D1-A', label0:'Meşe'}))
      await field(key).fill(value)
    const png = await page.locator('h2').first().screenshot()
    await page.locator('input[type=file]').setInputFiles({name:'test.png', mimeType:'image/png', buffer:png})
    await page.locator('.cat-photo img').waitFor()
    await fits()
    await button('Ürünü kaydet')
    const card = page.locator('.cat-product').filter({ hasText: 'D1-A' })
    await card.locator('img').waitFor()
    assert.match(await card.innerText(), /125,75/)
    await page.getByRole('searchbox').fill('mutfak')
    assert.equal(await page.locator('.cat-product').count(), 1)
    await button('Düzenle', card)
    assert.equal(await field('purchasePrice').inputValue(), '100.25')
    await field('name').fill('Yeni masa')
    await field('salePrice').fill('250.5')
    await field('minStock').fill('1.5')
    await button('Değişiklikleri kaydet')
    await page.getByText(/minimum stok tam sayı/).waitFor()
    await field('minStock').fill('4')
    await button('Fotoğrafı kaldır')
    await fits()
    await button('Değişiklikleri kaydet')
    await card.getByText('Yeni masa').waitFor()
    assert.match(await card.innerText(), /250,50/)
    assert.match(await card.innerText(), /Minimum stok 4/)
    assert.equal(await card.locator('img').count(), 0)
    await button('Pasif yap', card)
    await card.getByText('Pasif', { exact:true }).waitFor()
    await button('Yeni ürün')
    await page.getByLabel('Ürün türü').selectOption('kit')
    assert.doesNotMatch(await field('part1').innerText(), /D1-A/)
    await button('Vazgeç')
    await button('Aktif yap', card)
    await card.getByText('Aktif', { exact:true }).waitFor()
    await fits()
    await page.getByLabel('Firma', { exact:true }).selectOption('sample-worker')
    assert.equal(await page.getByRole('button', {name:'Ürün ve varyantlar'}).count(), 0)
    assert.deepEqual(errors, [])
    console.log(width, 'OK')
    await page.close()
  }
} finally {
  await browser?.close()
  await server.close()
}
