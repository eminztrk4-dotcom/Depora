export type Inputs = {
  materials:{name:string,quantity:string,rate:string}[]
  minutes:string, hourly:string, packaging:string, overhead:string, extraWaste:string
}
export type Snapshot = {sale:string, plan:Inputs, actual:Inputs}

// Integer minor units. Round each material and the labour subtotal half up.
function scaled(raw:string, digits=2) {
  const value = raw.trim().replace(',', '.')
  if (!value) return null
  if (!/^\d{1,12}(\.\d+)?$/.test(value)) throw Error('Geçerli bir tutar veya miktar girin.')
  const [whole, fraction=''] = value.split('.')
  if (fraction.length > digits) throw Error('En fazla '+digits+' ondalık basamak kullanın.')
  return BigInt(whole+fraction.padEnd(digits,'0'))
}
export function calculate(input:Inputs,sale:string) {
  const sales = scaled(sale)
  const values = [scaled(input.packaging),scaled(input.overhead),scaled(input.extraWaste)]
  const minutes = scaled(input.minutes,0), hourly = scaled(input.hourly)
  values.push(minutes===null || hourly===null ? null : (minutes*hourly+30n)/60n)
  if (!input.materials.length) values.push(null)
  for (const item of input.materials) {
    const qty = scaled(item.quantity,3), rate = scaled(item.rate)
    values.push(!item.name.trim() || qty===null || rate===null ? null : (qty*rate+500n)/1000n)
  }
  if (values.includes(null)) return {total:null,contribution:null,margin:null}
  const cents = values.reduce<bigint>((sum,n)=>sum+(n??0n),0n)
  if (cents>BigInt(Number.MAX_SAFE_INTEGER)) throw Error('Tutar çok büyük.')
  const delta = sales===null ? null : sales-cents
  const magnitude = delta!==null && delta<0n ? -delta : delta
  return {total:Number(cents)/100, contribution:delta===null ? null : Number(delta)/100,
    margin:!sales || magnitude===null ? null :
      Number((magnitude*10000n+sales/2n)/sales)*(delta!<0n?-1:1)/100}
}
