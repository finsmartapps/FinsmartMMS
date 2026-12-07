// HTML version of the outreach email: the plain-text body plus Piyush's branded signature card
// (same card the Finsmart signature generator produces, "without certifications" variant).
// The plain-text part is always sent alongside, so mail clients that block images still read cleanly.

const H = 'https://242729172.fs1.hubspotusercontent-na2.net/hubfs/242729172/2026/Signature%20images/'
const IMG = {
  phone: H + 'Phone%20Icon.png',
  email: H + 'Email%20Icon.png',
  globe: H + 'Globe%20Icon.png',
  logo: H + 'Finsmart_Logo_ColorBaseline.png',
  li: H + 'LinkedIn.png',
  ig: H + 'IG.png',
  x: H + 'X.png',
  fb: H + 'FB.png',
}

export const SIGNATURE = {
  name: 'Piyush Devnani',
  title: 'Business Development Manager',
  phones: ['+1 631 505 5757', '+91 77440 99934'],
  email: 'piyush.d@finsmartaccounting.com',
  photo: process.env.ABM_SIGNATURE_PHOTO || 'https://finsmart-mms-hazel.vercel.app/signatures/piyush.png',
}

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const F = 'font-family:Arial,Helvetica,sans-serif;'

function row(icon: string, inner: string, last = false) {
  return `<table cellpadding="0" cellspacing="0" border="0" style="margin-bottom:${last ? 0 : 5}px;"><tr>`
    + `<td width="20" valign="middle" style="padding-right:8px;"><img src="${icon}" width="20" height="20" alt="" style="display:block;"></td>`
    + `<td valign="middle" style="font-size:11px;color:#444;${F}">${inner}</td></tr></table>`
}

function social(href: string, src: string, alt: string, pad = true) {
  return `<td${pad ? ' style="padding-right:6px;"' : ''}><a href="${href}" style="display:inline-block;line-height:0;text-decoration:none;">`
    + `<img src="${src}" width="25" height="25" alt="${alt}" style="display:block;border-radius:5px;"></a></td>`
}

export function signatureHtml(): string {
  const s = SIGNATURE
  const phones = s.phones.map(p => `<a href="tel:${p.replace(/[^+\d]/g, '')}" style="color:#444;text-decoration:none;">${esc(p)}</a>`).join(' | ')
  const top = '<tr><td style="padding:20px 18px 20px 20px;">'
    + '<table cellpadding="0" cellspacing="0" border="0" width="100%"><tr>'
    + '<td width="88" valign="middle" style="padding-right:22px;">'
    + `<img src="${esc(s.photo)}" width="88" height="88" alt="${esc(s.name)}" style="display:block;width:88px;height:88px;border-radius:50%;border:3px solid #FF0000;"></td>`
    + '<td valign="middle">'
    + `<div style="font-size:20px;font-weight:700;color:#FF0000;margin-bottom:2px;line-height:1.2;${F}">${esc(s.name)}</div>`
    + `<div style="font-size:11px;color:#888;font-weight:400;margin-bottom:10px;${F}">${esc(s.title)}</div>`
    + row(IMG.phone, phones)
    + row(IMG.email, `<a href="mailto:${esc(s.email)}" style="color:#444;text-decoration:none;">${esc(s.email)}</a>`)
    + row(IMG.globe, '<a href="https://www.finsmartaccounting.com" style="color:#444;text-decoration:none;">www.finsmartaccounting.com</a>', true)
    + '</td>'
    + '<td width="1" style="width:1px;background:#FF0000;">&nbsp;</td>'
    + '<td width="185" valign="middle" align="center" style="width:185px;padding-left:14px;">'
    + '<table cellpadding="0" cellspacing="0" border="0" align="center">'
    + `<tr><td align="center" style="padding-bottom:14px;"><img src="${IMG.logo}" width="195" alt="Finsmart" style="display:block;width:195px;height:auto;"></td></tr>`
    + '<tr><td align="center"><table cellpadding="0" cellspacing="0" border="0"><tr>'
    + social('https://in.linkedin.com/company/finsmart-accounting', IMG.li, 'LinkedIn')
    + social('https://www.instagram.com/finsmart_accounting/', IMG.ig, 'Instagram')
    + social('https://x.com/Finsmart_', IMG.x, 'X')
    + social('https://www.facebook.com/FinsmartAccounting', IMG.fb, 'Facebook', false)
    + '</tr></table></td></tr></table></td>'
    + '</tr></table></td></tr>'
  const bottom = '<tr><td style="background:#FF0000;height:6px;font-size:0;line-height:0;">&nbsp;</td></tr>'
  return '<table width="620" cellpadding="0" cellspacing="0" border="0" style="width:620px;background:#fff;border-radius:6px;overflow:hidden;">'
    + top + bottom + '</table>'
}

// Plain-text draft (greeting + body + 3-line text signature) -> HTML email with the card in place of the text signature.
export function htmlFromPlain(body: string, senderName: string): string {
  const cut = Math.max(body.lastIndexOf(`\n\nRegards,\n${senderName}`), body.lastIndexOf(`\n\n${senderName}`))
  const core = (cut > 0 ? body.slice(0, cut) : body).trim()
  const paras = core.split(/\n{2,}/).map(p =>
    `<p style="margin:0 0 14px 0;">${esc(p).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>').replace(/\n/g, '<br>')}</p>`).join('')
  return `<div style="font-size:14px;line-height:1.5;color:#222;${F}">${paras}<p style="margin:0 0 12px 0;">Regards,</p>${signatureHtml()}</div>`
}
