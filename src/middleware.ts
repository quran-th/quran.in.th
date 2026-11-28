import { defineMiddleware } from 'astro:middleware'

// Browsers wrap Thai at dictionary word boundaries, which splits compounds such as
// ความ|หมาย or ภาษา|ไทย across lines. These phrases are kept on one line; lines can
// still break between them and at spaces. Keep entries short enough to fit a phone
// line at heading size (~16 characters).
const PHRASES = [
  'อย่างรู้ความหมาย', 'ความหมายภาษาไทย', 'ความหมาย', 'ภาษาไทย', 'อัลกุรอาน', 'กุรอาน',
  'ทีละอายะห์', 'อายะห์', 'ซูเราะห์', 'หน้ามุศฮัฟ', 'มุศฮัฟ', 'แบบหนังสือ', 'สารบัญ',
  'ฟังเสียงอ่าน', 'เสียงอ่าน', 'อรรถาธิบาย', 'ฉบับย่อ', 'อัสบาบุนนุซูล', 'คำอธิบาย',
  'คลังความรู้', 'รายการโปรด', 'ร่วมขับเคลื่อน', 'มีส่วนร่วม', 'อาสาสมัคร', 'นักพัฒนา',
  'ซอฟต์แวร์', 'ฐานข้อมูล', 'ผู้ใช้ข้อมูล', 'คำแปล', 'เชิงอรรถ', 'ตรวจทาน', 'ต้นฉบับพิมพ์',
  'ฉบับพิมพ์', 'ฉบับออนไลน์', 'ฉบับตรวจทาน', 'สม่ำเสมอ', 'ข้อผิดพลาด', 'ประมวลผล',
  'อัตโนมัติ', 'ผู้รับผิดชอบ', 'เปิดเผย', 'ประวัติ', 'การแก้ไข', 'มักกียะฮ์', 'มะดะนียะฮ์',
  'การอ่าน', 'ทั่วไป', 'เริ่มต้น', 'ตั้งแต่', 'ที่ต้องการ', 'ด้านล่าง', 'หน้าเดียว',
  'สลับไปมา', 'ที่มา', 'ประทานลงมา', 'เหตุการณ์', 'กลับมาอ่าน', 'ใกล้ตัว', 'ส่วนตัว',
  'ต้อนรับ', 'ถูกต้อง', 'ทุกบรรทัด', 'บรรทัด', 'ติดตาม', 'โครงการ', 'ทุกคน', 'ถนัด',
  'จดไว้', 'การประมวลผล', 'ทุกการแก้ไข', 'ทุกอายะห์', 'รายชื่อ', 'คำแปลข้างตัวบท', 'ตัวบท', 'แตะอายะห์', 'เปิดความหมาย', 'ซูเราะห์ไหน', 'กำกับ', 'ไปด้วยกัน', 'ไปกับเรา', 'ทุกอย่าง',
]
// Hyphenated transliterations (อัล-ฟาติฮะฮ์) count as one phrase too.
const pattern = new RegExp(
  `[\\u0E00-\\u0E7F]+-[\\u0E00-\\u0E7F]+|${[...PHRASES].sort((a, b) => b.length - a.length).join('|')}`,
  'g',
)
const SKIP = /^<(\/?)(head|script|style|svg|textarea|title)\b/i

function keepThaiPhrases(html: string): string {
  let skipping = 0
  return html
    .split(/(<[^>]*>)/)
    .map((part) => {
      if (part.startsWith('<')) {
        const m = part.match(SKIP)
        if (m && !part.endsWith('/>')) skipping += m[1] ? -1 : 1
        return part
      }
      if (skipping > 0 || !/[฀-๿]/.test(part)) return part
      // <wbr> on each side: iOS Safari will not break between two adjacent no-wrap phrases on its own.
      const kept = part.replace(pattern, (w) => `<wbr><span class="th-keep">${w}</span><wbr>`)
      // One wrapper per text run, so a flex parent sees one item instead of spacing each phrase by its gap.
      return kept === part ? part : `<span>${kept}</span>`
    })
    .join('')
}

export const onRequest = defineMiddleware(async (context, next) => {
  const response = await next()
  const isThaiPage = context.url.pathname.replace(/\/$/, '') === '/th'
  if (!isThaiPage || !response.headers.get('content-type')?.includes('text/html')) return response
  return new Response(keepThaiPhrases(await response.text()), {
    status: response.status,
    headers: response.headers,
  })
})
