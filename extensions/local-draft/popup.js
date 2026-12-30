import {countLength} from '../../prototype/count.length.ts'

const get = id => document.getElementById(id)
const words = {
  en: {
    language:'العربية', title:'Local draft', notice:'Closing this popup discards your text. Export before leaving.',
    brandLabel:'Brand ID from Postral', target:'Platform', bodyLabel:'Post text',
    previewLabel:'Preview', copy:'Copy JSON', save:'Download JSON',
    empty:'Your text will appear here.', missing:'Enter a brand ID to export.',
    invalid:'Use 1–100 letters A–Z or a–z, digits, dots, hyphens or underscores.',
    long:'Shorten the post to fit the limit.', blank:'Write or paste your post.',
    ready:'Export creates a local request. Nothing is published.',
    copied:'Draft JSON copied.', saved:'Download requested.', failed:'Export failed. Try the other option.'
  },
  ar: {
    language:'English', title:'مسودة محلية', notice:'يُحذف النص عند إغلاق النافذة. صدّر المسودة قبل المغادرة.',
    brandLabel:'معرّف العلامة التجارية من بوسترال', target:'المنصة', bodyLabel:'نص المنشور',
    previewLabel:'معاينة', copy:'نسخ JSON', save:'تنزيل JSON',
    empty:'سيظهر النص هنا.', missing:'أدخل معرّف العلامة التجارية للتصدير.',
    invalid:'استخدم من ١ إلى ١٠٠ حرف لاتيني أو رقم أو نقطة أو شرطة أو شرطة سفلية.',
    long:'اختصر المنشور ليلائم الحد المسموح.', blank:'اكتب المنشور أو الصق النص.',
    ready:'ينشئ التصدير طلبًا محليًا. لن يُنشر شيء.',
    copied:'نُسخت المسودة بصيغة JSON.', saved:'طُلب تنزيل الملف.', failed:'تعذّر التصدير. جرّب الخيار الآخر.'
  }
}
let lang = navigator.language.startsWith('ar') ? 'ar' : 'en'
let current
function feedback(message, error=false) {
  get('feedback').textContent = words[lang][message]
  get('feedback').classList.toggle('error',error)
}
function render() {
  const brand = get('brand').value.trim()
  const body = get('body').value
  const account = document.querySelector('input[name=account]:checked').value
  const cap = account === 'x' ? 280 : 500
  const size = [...body].length
  const over = size > (account === 'x' ? 8192 : 500)
  const count = over ? size : countLength(account,body)
  const tooLong = over || count > cap
  const invalid = !/^[A-Za-z0-9_.-]{1,100}$/.test(brand)
  const blank = !body.trim() || /[\0\uD800-\uDFFF]/u.test(body)
  const problem = tooLong ? 'long' : invalid ? (brand ? 'invalid' : 'missing') : blank ? 'blank' : ''
  get('brand').setAttribute('aria-invalid',String(invalid && !!brand))
  get('body').setAttribute('aria-invalid',String(tooLong || (blank && !!body)))
  get('count').textContent = count + ' / ' + cap
  get('count').classList.toggle('error',tooLong)
  get('previewLabel').textContent = words[lang].previewLabel + ' · ' + (account === 'x' ? 'X' : 'Threads')
  get('preview').textContent = body || words[lang].empty
  feedback(problem || 'ready',tooLong || (invalid && !!brand))
  get('save').disabled = get('copy').disabled = !!problem
  if (problem) current = undefined
  else if (current?.brand !== brand || current?.account !== account || current?.body !== body) {
    current = {op:'draft',brand,id:crypto.randomUUID(),account,body}
  }
}
function translate() {
  document.documentElement.lang = lang
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  for (const [id,value] of Object.entries(words[lang])) {
    if (get(id)) get(id).textContent = value
  }
  get('language').lang = lang === 'ar' ? 'en' : 'ar'
  render()
}
async function exportDraft(copy) {
  render()
  if (!current) return
  const draft = current
  const json = JSON.stringify(draft)
  try {
    if (copy) await navigator.clipboard.writeText(json)
    else {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([json], {type:'application/json'}))
      link.download = 'postral-' + draft.id + '.json'
      try { link.click() } finally { setTimeout(() => URL.revokeObjectURL(link.href), 10000) }
    }
    if (draft === current) feedback(copy ? 'copied' : 'saved')
  } catch {
    if (draft === current) feedback('failed',true)
  }
}
get('language').onclick = () => { lang = lang === 'ar' ? 'en' : 'ar'; translate() }
get('copy').onclick = () => exportDraft(true)
get('save').onclick = () => exportDraft(false)
document.addEventListener('input', render)
translate()
