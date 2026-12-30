const path = require('node:path')
const { writeFile } = require('node:fs/promises')

function createMinutesExporter({ appUrl, documents, choose }) {
  let busy = false
  return async function saveMinutes({ sender, senderFrame }, title) {
    if (busy || !senderFrame || senderFrame !== sender.mainFrame || senderFrame.url !== appUrl ||
        typeof title !== 'string') return 'failed'
    busy = true
    try {
      const label = Array.from(title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim()).slice(0, 100).join('')
      const pdf = await sender.printToPDF({
        pageSize: 'A4', printBackground: true, preferCSSPageSize: true, displayHeaderFooter: false,
      })
      if (!pdf.length || senderFrame !== sender.mainFrame || senderFrame.url !== appUrl) return 'failed'
      const { canceled, filePath } = await choose(sender, {
        title: '회의록 PDF 저장',
        defaultPath: path.join(documents, '회의록_' + label + '.pdf'),
        filters: [{ name: 'PDF 문서', extensions: ['pdf'] }],
      })
      if (canceled || !filePath) return 'cancelled'
      if (!path.isAbsolute(filePath) || path.extname(filePath).toLowerCase() !== '.pdf') return 'failed'
      await writeFile(filePath, pdf)
      return 'saved'
    } catch {
      return 'failed'
    } finally {
      busy = false
    }
  }
}

module.exports = { createMinutesExporter }
