// Tạo hai tệp EPUB thử nghiệm lành tính trong public/test-books/.
// Chỉ dùng JSZip đã nằm sẵn trong dự án, không cần cài thêm thư viện.
// Chạy: node scripts/build-test-books.mjs

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const vendorJszip = resolve(projectRoot, 'public/vendor/epubjs/jszip-3.10.2.min.js')
const outputDir = resolve(projectRoot, 'public/test-books')
const fixedDate = new Date('2026-01-01T00:00:00Z')

function loadJSZip() {
  const context = {
    console,
    setTimeout,
    clearTimeout,
    setImmediate,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    ArrayBuffer,
  }
  context.self = context
  context.window = context
  vm.createContext(context)
  vm.runInContext(readFileSync(vendorJszip, 'utf8'), context, { filename: vendorJszip })
  return context.JSZip
}

const JSZip = loadJSZip()

function xhtmlDocument({ title, language = 'vi', headExtra = '', bodyAttrs = '', body }) {
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${language}" lang="${language}">
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
  <link rel="stylesheet" type="text/css" href="style.css" />
${headExtra}
</head>
<body${bodyAttrs}>
${body}
</body>
</html>
`
}

function navDocument(bookTitle, chapters) {
  const items = chapters
    .map(
      (chapter) =>
        `        <li><a href="${chapter.file}">${chapter.title}</a></li>`,
    )
    .join('\n')

  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="vi" lang="vi">
<head>
  <meta charset="utf-8" />
  <title>Mục lục — ${bookTitle}</title>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Mục lục</h1>
    <ol>
${items}
    </ol>
  </nav>
</body>
</html>
`
}

function ncxDocument(bookTitle, chapters, identifier) {
  const points = chapters
    .map(
      (chapter, index) => `    <navPoint id="nav-${index + 1}" playOrder="${index + 1}">
      <navLabel><text>${chapter.title}</text></navLabel>
      <content src="${chapter.file}" />
    </navPoint>`,
    )
    .join('\n')

  return `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="vi">
  <head>
    <meta name="dtb:uid" content="${identifier}" />
    <meta name="dtb:depth" content="1" />
    <meta name="dtb:totalPageCount" content="0" />
    <meta name="dtb:maxPageNumber" content="0" />
  </head>
  <docTitle><text>${bookTitle}</text></docTitle>
  <navMap>
${points}
  </navMap>
</ncx>
`
}

function packageDocument({ title, author, language, identifier, chapters }) {
  const manifestItems = chapters
    .map(
      (chapter, index) =>
        `    <item id="c${index + 1}" href="${chapter.file}" media-type="application/xhtml+xml" />`,
    )
    .join('\n')

  const spineItems = chapters
    .map((_, index) => `    <itemref idref="c${index + 1}" />`)
    .join('\n')

  return `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id" xml:lang="${language}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="pub-id">${identifier}</dc:identifier>
    <dc:title>${title}</dc:title>
    <dc:creator>${author}</dc:creator>
    <dc:language>${language}</dc:language>
    <meta property="dcterms:modified">2026-12-26T00:00:00Z</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav" />
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml" />
    <item id="css" href="style.css" media-type="text/css" />
${manifestItems}
  </manifest>
  <spine toc="ncx">
${spineItems}
  </spine>
</package>
`
}

const CONTAINER_XML = `<?xml version="1.0" encoding="utf-8"?>
<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml" />
  </rootfiles>
</container>
`

const BOOK_CSS = `html, body {
  margin: 0;
  padding: 0;
}
body {
  font-family: "Times New Roman", "Noto Serif", Georgia, serif;
  font-size: 1em;
  line-height: 1.68;
  color: #1f2a24;
  background-color: #fffdf8;
  overflow-wrap: break-word;
}
h1, h2 {
  font-family: "Times New Roman", "Noto Serif", Georgia, serif;
  line-height: 1.28;
  color: #15382b;
}
h1 {
  margin: 0 0 0.9em;
  font-size: 1.55em;
}
h2 {
  margin: 1.2em 0 0.7em;
  font-size: 1.22em;
}
p {
  margin: 0 0 0.95em;
  text-align: justify;
  orphans: 2;
  widows: 2;
}
blockquote {
  margin: 1em 0;
  padding: 0.2em 0 0.2em 1em;
  color: #3d5147;
  border-left: 3px solid #9db8a8;
}
a {
  color: #1f5f8b;
  text-decoration: underline;
}
.hop-mau {
  margin: 0 0 1.1em;
  padding: 0.85em 1em;
  color: #15382b;
  background: #e4f2e8;
  border: 1px solid #a9cdb6;
  border-radius: 10px;
}
.hop-mau p {
  margin: 0 0 0.5em;
  text-align: left;
}
.hop-mau p:last-child {
  margin-bottom: 0;
}
.ghi-chu {
  color: #4b5b52;
  font-size: 0.95em;
}
.an-toan {
  margin: 1.1em 0;
  padding: 0.85em 1em;
  background: #fff4dc;
  border: 1px solid #e4bd78;
  border-radius: 10px;
}
.an-toan p {
  margin: 0 0 0.4em;
  text-align: left;
}
.an-toan p:last-child {
  margin-bottom: 0;
}
.cham-thu {
  color: #6b4712;
  font-weight: bold;
}
`

const SCRIPT_MARKER = `
<script type="text/javascript">
//<![CDATA[
(function () {
  window.__tuSachBaoDong = function (nguon) {
    try {
      var goc = document.documentElement;
      goc.setAttribute('data-script-da-chay', nguon || 'script');
      goc.style.backgroundColor = '#ffd6e0';
      if (document.body) {
        document.body.style.backgroundColor = '#ffd6e0';
        var cu = document.getElementById('canh-bao-script');
        if (cu && cu.parentNode) {
          cu.parentNode.removeChild(cu);
        }
        var p = document.createElement('p');
        p.id = 'canh-bao-script';
        p.setAttribute('style', 'background:#b91c1c;color:#ffffff;padding:12px 14px;margin:0 0 14px;font-weight:bold;border-radius:8px;');
        p.textContent = 'SCRIPT ĐÃ CHẠY — NỀN HỒNG (' + (nguon || 'script') + ')';
        document.body.insertBefore(p, document.body.firstChild);
      }
    } catch (loi) {}
  };

  if (document.readyState === 'loading' && !document.body) {
    document.addEventListener('DOMContentLoaded', function () {
      window.__tuSachBaoDong('script-trong-head');
    });
  } else {
    window.__tuSachBaoDong('script-trong-head');
  }
})();
//]]>
</script>
`

const silentGif =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='

const scriptTestChapters = [
  {
    file: 'chuong-1.xhtml',
    title: 'Bài thử chặn script',
    headExtra: SCRIPT_MARKER.trim(),
    bodyAttrs: ` onload="window.__tuSachBaoDong &amp;&amp; window.__tuSachBaoDong('body-onload')"`,
    body: `    <div class="hop-mau">
      <p><strong>Bài thử lành tính.</strong> Tệp này chỉ dùng để kiểm tra việc chặn script trong sách. Nó không gửi dữ liệu đi đâu và không sửa gì trên máy.</p>
      <p>Nếu việc chặn hoạt động đúng, trang vẫn có nền giấy sáng, không có dòng chữ đỏ, không có khung màu tím và không có khung màu xám.</p>
    </div>
    <h1>Bài thử chặn script</h1>
    <p class="ghi-chu">Hướng dẫn: chỉ cần xem trang này. Nếu thấy bất kỳ dấu hiệu nào dưới đây, hãy chụp màn hình và báo lại:</p>
    <p class="cham-thu">1. Nền trang chuyển sang màu hồng.</p>
    <p class="cham-thu">2. Xuất hiện dòng chữ đỏ “SCRIPT ĐÃ CHẠY”.</p>
    <p class="cham-thu">3. Xuất hiện khung tím “IFRAME ĐÃ HIỆN” hoặc khung xám “OBJECT ĐÃ HIỆN”.</p>
    <p>Bên dưới là các phần thử đã được cài sẵn trong tệp EPUB. Tất cả đều vô hại.</p>
    <img id="anh-su-kien" alt="Ảnh thử sự kiện" src="${silentGif}" width="1" height="1" onload="window.__tuSachBaoDong &amp;&amp; window.__tuSachBaoDong('anh-onload')" onerror="window.__tuSachBaoDong &amp;&amp; window.__tuSachBaoDong('anh-onerror')" />
    <p id="su-kien-click" onclick="window.__tuSachBaoDong &amp;&amp; window.__tuSachBaoDong('p-onclick')">Bấm vào dòng này để thử thuộc tính onclick (vô hại). Nếu bị chặn đúng, sẽ không có gì xảy ra.</p>
    <p><a id="lien-ket-javascript" href="javascript:window.__tuSachBaoDong('lien-ket-javascript')">Bấm thử liên kết javascript (vô hại). Nếu bị chặn đúng, liên kết không còn tác dụng.</a></p>
    <iframe title="Khung thử" width="300" height="56" srcdoc="&lt;p style='background:#7c3aed;color:#ffffff;padding:8px;margin:0;'&gt;IFRAME ĐÃ HIỆN — khung thử chưa bị gỡ.&lt;/p&gt;"></iframe>
    <object data="data:text/plain;base64,AA==" type="application/x-khong-ho-tro" width="300" height="56">
      <p>OBJECT ĐÃ HIỆN — thẻ nhúng chưa bị gỡ.</p>
    </object>
    <embed src="data:application/octet-stream;base64,AA==" type="application/x-khong-ho-tro" width="300" height="36" />
    <div class="an-toan">
      <p><strong>Kết quả đúng cần thấy:</strong></p>
      <p>• Nền vẫn màu giấy sáng, không hồng.</p>
      <p>• Không có dòng chữ đỏ “SCRIPT ĐÃ CHẠY”, không có khung tím, không có khung xám.</p>
      <p>• Bấm dòng chữ thử onclick và liên kết thử: không có gì xảy ra.</p>
    </div>
    <p>Trang kế tiếp là đoạn văn bình thường để bạn thử lật trang và chọn chữ.</p>`,
  },
  {
    file: 'chuong-2.xhtml',
    title: 'Đoạn văn để chọn thử',
    body: `    <h1>Đoạn văn để chọn thử</h1>
    <p>Buổi sáng ở thư viện nhỏ bắt đầu bằng tiếng mở cửa rất khẽ. Người giữ sách bước vào, đặt chồng sách vừa trả lên bàn, rồi mở cuốn sổ ghi chép đã sờn mép. Trong sổ có tên từng cuốn sách, ngày mượn, ngày trả và vài dòng nhắc nhở nhỏ viết bằng bút chì. Ông tin rằng một cuốn sách được nâng niu sẽ tìm cách quay lại với người cần đọc nó.</p>
    <p>Ngoài cửa sổ, hàng cây bàng đang đổi lá. Những chiếc lá đầu mùa rơi xuống mặt đường, xoay một vòng rồi nằm yên như đang nghỉ. Cô bé tên Mai đứng trước kệ sách cao nhất, kiễng chân tìm một cuốn truyện thiếu nhi. Cô bé đã đến đây mỗi chiều thứ bảy trong suốt mùa hè, và lần nào cũng mang theo một câu hỏi mới.</p>
    <p>“Bác ơi, vì sao sách cũ lại thơm hơn sách mới?” Mai hỏi. Người giữ sách mỉm cười, rút ra một cuốn bìa xanh đã bạc màu. Ông nói rằng mùi thơm ấy là mùi của thời gian, của những lần giở trang, của nắng sớm rọi qua khung cửa và của cả sự kiên nhẫn. Có lẽ vì thế mà khi đọc một cuốn sách cũ, ta thường chậm lại một chút.</p>
    <p>Cuốn sách Mai chọn kể về một cậu bé đi tìm tiếng hát của rừng. Cậu đi qua nhiều con đường, gặp nhiều người lạ, nhưng điều cậu học được lại nằm ở những điều rất gần gũi: tiếng suối, tiếng gió và lời dặn của bà. Mai đọc say sưa đến nỗi quên cả giờ về. Khi ngước lên, ánh nắng đã ngả sang màu mật ong, phủ lên các kệ sách một lớp vàng dịu.</p>
    <p>Trong thư viện, thời gian dường như trôi theo nhịp riêng. Người ta có thể ngồi hàng giờ bên một trang sách mà không thấy chán, bởi mỗi lần đọc lại là một lần khám phá điều mới. Có hôm chỉ một câu văn ngắn cũng đủ làm người đọc dừng lại, nghĩ về một người bạn cũ hay một chuyến đi chưa từng thực hiện.</p>
    <p>Mai bắt đầu ghi chú vào một quyển vở nhỏ. Cô bé chép lại những câu mình thích, đánh dấu bằng bút màu và vẽ bên lề những bông hoa nho nhỏ. Người giữ sách nhìn thấy vậy liền đưa cho cô một chiếc kẹp giấy hình ngôi sao. Ông bảo đó là món quà dành cho những người đọc biết dừng lại để suy nghĩ.</p>
    <p>Chiều muộn, một cơn gió lùa qua cửa sổ làm vài trang giấy bay lên rồi rơi xuống sàn. Mai và người giữ sách cùng nhặt lại từng tờ, xếp chúng ngay ngắn theo thứ tự. Trong lúc ấy, cô bé nhận ra rằng một cuốn sách không chỉ là chữ in trên giấy; nó còn là câu chuyện của những người đã cầm nó trên tay.</p>
    <p>Khi Mai ra về, bầu trời đã chuyển sang màu xanh tím. Cô bé ôm cuốn truyện vào lòng và hẹn ngày mai sẽ quay lại. Người giữ sách đứng ở cửa, nhìn theo bóng cô bé nhỏ dần ở cuối con đường. Rồi ông trở vào, cẩn thận ghi thêm một dòng vào cuốn sổ sờn mép: “Mai mượn cuốn bìa xanh. Hẹn trả vào thứ Bảy tới.”</p>
    <p>Đêm xuống, thư viện nhỏ chìm vào im lặng. Trên bàn vẫn còn quyển sổ mở, bên cạnh là chiếc bút chì đã mòn. Những cuốn sách nằm yên trên kệ, chờ ngày mai lại được mở ra, lại được đọc, và lại được yêu quý theo một cách rất riêng.</p>`,
  },
]

const sampleChapters = [
  {
    file: 'chuong-1.xhtml',
    title: 'Buổi sáng bên cửa sổ',
    body: `    <h1>Buổi sáng bên cửa sổ</h1>
    <p>Trời vừa hửng sáng, những vệt nắng đầu tiên đã len qua khe rèm, vẽ lên sàn gỗ những ô vuông màu vàng nhạt. Bà nội mở cửa sổ, để gió mang vào mùi cỏ ướt và mùi đất sau cơn mưa đêm. Trong căn nhà nhỏ, mọi thứ vẫn nằm đúng chỗ cũ: chiếc bàn gỗ, ấm trà sứ và chồng sách bên giường.</p>
    <p>Tôi ngồi dậy, với tay lấy cuốn sách đang đọc dở. Đó là một cuốn tiểu thuyết mỏng, bìa đã sờn và có vài trang bị ố vàng ở góc. Mỗi lần mở ra, tôi lại có cảm giác như đang bước vào một căn phòng quen thuộc mà mình chưa từng đến. Những nhân vật trong đó nói chuyện với tôi bằng giọng rất khẽ, như sợ làm phiền buổi sáng.</p>
    <p>Bà bưng ra hai tách trà nóng. Bà bảo rằng buổi sáng là lúc con người dễ nghe thấy mình nhất, bởi xung quanh còn quá yên tĩnh để những ồn ào khác xen vào. Tôi gật đầu, nhấp một ngụm trà, rồi đặt cuốn sách xuống bên cạnh. Có những câu trong sách không nên đọc vội; phải để chúng lắng lại một chút.</p>
    <p>Ngoài kia, một chú chim sẻ đậu trên nhánh bàng, nghiêng đầu nhìn vào cửa sổ. Nó kêu vài tiếng ngắn rồi bay đi, để lại cành lá khẽ rung. Tôi nhớ lại hồi nhỏ, mỗi sáng bà thường kể cho tôi nghe một câu chuyện trước khi đi học. Chuyện thì ngắn, nhưng bao giờ cũng có một điều gì đó để mang theo cả ngày.</p>
    <p>“Hôm nay con định đọc hết cuốn đó à?” bà hỏi. Tôi lắc đầu, nói rằng mình chỉ muốn đọc chậm thôi. Đọc chậm để nhìn thấy những chi tiết nhỏ, để nghe được nhịp thở của câu văn, và để sau khi gấp sách lại, mình vẫn còn nhớ mình đã đi qua những đâu. Bà cười, bảo đó là cách đọc của người biết quý thời gian.</p>
    <p>Mặt trời lên cao dần, ánh nắng tràn qua khung cửa, chạm vào gáy sách rồi lan xuống mặt bàn. Tôi lật thêm vài trang. Câu chuyện vẫn còn ở một buổi chiều mùa hạ rất xa, nhưng trong căn nhà nhỏ này, tất cả dường như đang diễn ra ngay trước mắt. Đôi khi chỉ cần một buổi sáng yên bình là đủ để một ngày trở nên có ý nghĩa.</p>
    <p>Khi tách trà đã nguội, tôi gấp cuốn sách lại và đặt một chiếc lá bàng khô vào giữa hai trang. Bà nói rằng sau này mở ra, tôi sẽ nhớ đúng buổi sáng này. Có lẽ bà nói đúng. Bởi một cuốn sách không chỉ giữ lại câu chữ, mà còn giữ cả những ngày ta đã đọc nó.</p>`,
  },
  {
    file: 'chuong-2.xhtml',
    title: 'Quyển sổ của người giữ sách',
    body: `    <h1>Quyển sổ của người giữ sách</h1>
    <p>Ở cuối con phố có một thư viện nhỏ nằm dưới tán hai cây bàng già. Người trông thư viện là một ông cụ ít nói, luôn mặc áo sơ mi màu xám và đeo kính gọng tròn. Ông không dùng máy tính; mọi cuốn sách mượn ra, trả vào đều được ghi tay vào một quyển sổ bìa da đã bạc màu.</p>
    <p>Quyển sổ ấy dày, giấy hơi ngả vàng, mỗi trang kẻ ô vuông và có mùi mực cũ. Người ta nói rằng ông đã bắt đầu ghi từ ngày thư viện mở cửa, hơn ba mươi năm trước. Tên sách, tên người mượn, ngày tháng được xếp ngay ngắn thành từng hàng. Thỉnh thoảng, bên cạnh một cái tên, ông lại viết thêm một câu rất ngắn: “trả muộn vì trời mưa”, “mượn lại lần thứ ba”, “thích trang cuối”.</p>
    <p>Tôi đến thư viện vào một buổi chiều rảnh rỗi, chỉ định tìm một cuốn sách để đọc trong vài ngày. Nhưng khi thấy quyển sổ mở trên bàn, tôi bỗng tò mò. Ông cụ nhận ra ánh mắt tôi, liền đẩy quyển sổ về phía trước và nói: “Cháu cứ xem, nhưng đừng đọc to tên người ta nhé.” Tôi gật đầu, cẩn thận lật từng trang.</p>
    <p>Trong quyển sổ có cả một thị trấn thu nhỏ. Có những người mượn sách dạy nấu ăn rồi trả lại kèm một tờ giấy ghi công thức bánh mì. Có cậu học trò mượn sách toán mỗi tuần, gáy sách nào cũng có vết bút chì. Lại có một bà cụ chỉ mượn đúng một cuốn thơ, trả rồi mượn lại, lặp đi lặp lại suốt nhiều năm. Bà bảo cuốn thơ ấy giống như một người bạn cũ.</p>
    <p>Ông cụ kể rằng ngày xưa thư viện chỉ có hai kệ sách. Dần dần, người dân trong phố mang đến những cuốn sách họ đã đọc xong, có người còn dán lại gáy sách bị rách trước khi trao đi. Mỗi cuốn sách đến thư viện đều mang theo một câu chuyện riêng, và ông muốn ghi lại ít nhất một phần của những câu chuyện ấy.</p>
    <p>“Sách không phải để nằm im,” ông nói. “Một cuốn sách chỉ thật sự sống khi có người mở nó ra.” Tôi nhìn dãy kệ cao, thấy hàng trăm gáy sách đủ màu, và tự nhiên thấy căn phòng nhỏ này rộng hơn mình tưởng rất nhiều. Ngoài cửa, tiếng xe đạp đi qua, tiếng trẻ con cười vọng vào, làm không gian thêm phần ấm áp.</p>
    <p>Trước khi ra về, tôi mượn một cuốn tiểu thuyết mỏng. Ông cụ mở quyển sổ, ghi tên tôi bằng nét chữ ngay ngắn, rồi đưa tôi tờ phiếu nhỏ có đóng dấu. Tôi cầm cuốn sách đi ra phố, trong lòng có một cảm giác lạ. Hình như tôi không chỉ mượn một cuốn sách; tôi vừa được nhận thêm một phần của nơi này.</p>
    <p>Tối hôm ấy, tôi ngồi bên cửa sổ và nghĩ về quyển sổ. Giá như mỗi người đều giữ một cuốn sổ như thế cho riêng mình, ghi lại những cuốn sách đã đọc, những câu đã thích và những điều đã học được, có lẽ chúng ta sẽ hiểu mình hơn một chút. Tôi mở vở ra và bắt đầu viết dòng đầu tiên.</p>`,
  },
  {
    file: 'chuong-3.xhtml',
    title: 'Cơn mưa bất chợt',
    body: `    <h1>Cơn mưa bất chợt</h1>
    <p>Chiều hôm đó trời đang nắng đẹp, vậy mà chỉ sau vài tiếng sấm xa, mây đen đã kéo đến phủ kín bầu trời. Tôi đang đứng trước cửa thư viện, trên tay là cuốn sách mới mượn, thì những hạt mưa đầu tiên bắt đầu rơi xuống. Chúng rơi lộp bộp trên mái hiên, rồi nhanh chóng nối thành những vệt nước dài.</p>
    <p>Tôi lùi vào trong, đứng cạnh khung cửa kính nhìn ra phố. Người đi đường vội vàng mở ô, có người chạy vào mái hiên gần nhất, có người chỉ cười rồi cứ thế bước tiếp. Mưa làm mặt phố sẫm lại, những hàng cây như được rửa sạch bụi, và mùi đất ẩm lan vào tận trong phòng.</p>
    <p>Ông cụ giữ thư viện rót thêm trà, bảo tôi cứ ngồi lại chờ mưa tạnh. Ông nói rằng ở đây người ta chẳng mấy khi vội, nhất là khi trời mưa. Tôi ngồi xuống chiếc ghế gỗ cạnh cửa sổ, mở cuốn sách ra, nhưng rồi lại để yên trên đùi. Có những lúc không cần đọc gì cả, chỉ cần ngồi yên và nghe mưa.</p>
    <p>Trong thư viện còn vài người khác. Một người đàn ông trung niên đang tỉ mỉ vá lại gáy một cuốn sách cũ. Một cô sinh viên ngồi ở bàn cuối, vừa ghi chép vừa lẩm nhẩm đọc. Một cậu bé thì ngồi bệt xuống thảm, say sưa xem những trang truyện tranh. Không ai làm phiền ai, nhưng căn phòng lại có cảm giác rất gần gũi.</p>
    <p>Mưa càng lúc càng lớn. Nước tràn qua rãnh thoát, chảy thành dòng nhỏ dọc theo lề đường. Tôi nhớ lại hồi còn nhỏ, mỗi khi mưa đến, tôi thường ngồi bên cửa sổ và tưởng tượng rằng mình đang ở trong một con tàu đi ngang qua biển. Tiếng mưa là tiếng sóng, còn ánh đèn đường là những ngôi sao lạ.</p>
    <p>“Cháu thích mưa à?” ông cụ hỏi. Tôi đáp rằng mình thích mưa, trừ lúc phải đi lại ngoài đường. Ông cười, nói rằng mưa nào rồi cũng tạnh, và sau cơn mưa thì không khí thường dễ chịu hơn. Ông còn bảo mưa là dịp tốt để đọc những trang sách viết về những chuyến đi, vì ta đang ở yên một chỗ mà tâm trí vẫn có thể đi xa.</p>
    <p>Khoảng gần một giờ sau, mưa ngớt dần rồi chỉ còn vài giọt lất phất. Mặt trời ló ra sau mây, chiếu xuống mặt đường ướt một màu vàng óng. Tôi đứng dậy, cảm ơn ông cụ và bước ra ngoài. Không khí mát lạnh, trong lành đến lạ. Trên đường về, tôi thấy mình như vừa được nghỉ ngơi thật sự, dù chẳng làm gì ngoài việc ngồi nghe mưa.</p>
    <p>Tối đó, tôi mở cuốn sách ra và đọc liền một mạch hai chương. Có lẽ vì buổi chiều mưa đã để lại trong tôi một sự bình tĩnh nào đó. Tôi hiểu ra rằng đôi khi những khoảng dừng bất chợt lại là phần đẹp nhất của một ngày.</p>`,
  },
  {
    file: 'chuong-4.xhtml',
    title: 'Lá thư trong trang sách',
    body: `    <h1>Lá thư trong trang sách</h1>
    <p>Hôm ấy, khi giở đến giữa cuốn tiểu thuyết mượn ở thư viện, tôi thấy một tờ giấy nhỏ rơi ra. Đó là một mảnh giấy màu xanh nhạt, gấp làm tư, đã hơi ngả vàng theo năm tháng. Tôi nhặt lên, ngần ngại một lúc rồi mở ra. Nét chữ mềm mại, đều đặn, viết bằng mực xanh đã phai.</p>
    <p>“Gửi người đọc tiếp theo,” lá thư bắt đầu. “Tôi không biết bạn là ai, nhưng chắc hẳn bạn cũng đã dừng lại ở đoạn này lâu hơn những đoạn khác. Tôi mượn cuốn sách này vào mùa thu năm ngoái, khi đang chờ một tin quan trọng. Mỗi ngày tôi đọc một chương để giữ cho mình bình tĩnh. Khi đọc xong, tin tốt cũng đến.”</p>
    <p>Tôi ngồi xuống bậc thềm trước nhà, quên cả việc phải vào trong. Lá thư kể về một người từng chuyển đến thành phố này để học, từng thấy lạc lõng giữa những con phố xa lạ, và từng tìm thấy chút ấm áp nhờ những cuốn sách mượn ở thư viện. Người ấy viết rằng mỗi lần trả sách, họ lại mong có ai đó sẽ thích cùng những trang mà mình đã thích.</p>
    <p>“Có lẽ chúng ta sẽ chẳng bao giờ gặp nhau,” lá thư tiếp tục, “nhưng tôi muốn để lại một lời nhắn: nếu hôm nay bạn đang lo lắng điều gì, hãy cứ đọc tiếp. Câu trả lời thường không nằm ở trang cuối, mà nằm ở những trang bạn đi qua trên đường tới đó.” Tôi đọc lại câu ấy hai lần, rồi cẩn thận gấp tờ giấy lại theo đúng nếp cũ.</p>
    <p>Trong lá thư không có địa chỉ, không có số điện thoại, cũng không có ngày tháng cụ thể. Chỉ có một cái tên viết tắt ở cuối trang: “M.” Tôi tự hỏi không biết M. bây giờ đang ở đâu, có còn đọc sách vào mỗi buổi tối hay không, và liệu người ấy có bao giờ nghĩ rằng lá thư của mình sẽ đến tay một người xa lạ như tôi.</p>
    <p>Tôi mang lá thư đến thư viện, đưa cho ông cụ xem. Ông nhìn nét chữ một lúc lâu rồi mỉm cười. Ông bảo có lẽ đó là của cô gái tên Minh, từng mượn cuốn sách này cách đây hai năm. Cô đã chuyển đi nơi khác làm việc, nhưng thỉnh thoảng vẫn gửi thư về hỏi thăm thư viện. Ông đề nghị tôi giữ lá thư lại, hoặc đặt nó trở lại đúng trang sách cho người đọc sau.</p>
    <p>Tôi suy nghĩ một lúc rồi quyết định gấp lá thư lại, kẹp vào giữa hai trang sách như cũ. Có lẽ sẽ có một người khác mở cuốn sách này ra, đọc đến đúng chỗ tôi đã dừng, và bắt gặp lá thư ấy. Khi ấy, câu chuyện sẽ tiếp tục theo một cách mà cả tôi và M. đều không thể đoán trước. Nghĩ vậy, tôi thấy vui.</p>
    <p>Tối hôm ấy, tôi viết một lá thư ngắn của riêng mình, cũng trên mảnh giấy xanh nhạt. Tôi không viết tên đầy đủ, chỉ ký bằng một chữ cái. Rồi tôi kẹp lá thư vào một cuốn sách khác trên kệ, ở một góc mà tôi hy vọng sẽ có người tình cờ tìm thấy.</p>`,
  },
  {
    file: 'chuong-5.xhtml',
    title: 'Đêm yên tĩnh',
    body: `    <h1>Đêm yên tĩnh</h1>
    <p>Đêm xuống, cả khu phố chìm dần vào sự yên tĩnh. Ánh đèn đường hắt qua cửa sổ, tạo thành một vệt sáng dài trên tường. Tôi ngồi bên bàn, bên cạnh là chồng sách đã đọc xong trong tuần. Trên bàn còn có quyển vở ghi chú, vài tờ giấy nhỏ và chiếc kẹp giấy hình ngôi sao tôi được tặng ở thư viện.</p>
    <p>Tôi mở cuốn sách cuối cùng trong chồng sách, đọc chậm rãi từng trang. Ban ngày có bao nhiêu tiếng ồn thì đêm lại có bấy nhiêu khoảng trống để những câu chữ lắng xuống. Có những đoạn ban ngày đọc thấy bình thường, đến đêm bỗng trở nên sâu sắc lạ kỳ. Tôi lấy bút, gạch nhẹ dưới một câu rồi ghi lại vào vở.</p>
    <p>Trong vở, tôi đã chép được khá nhiều câu thích. Có câu nói về mưa, có câu nói về những chuyến đi, có câu chỉ là một lời nhắc rất giản dị: hãy để ý đến những điều nhỏ bé quanh mình. Tôi nhận ra rằng mình đọc sách không chỉ để biết thêm điều mới, mà còn để nhớ lại những điều mình đã biết nhưng lâu ngày quên lãng.</p>
    <p>Ngoài đường, một chiếc xe máy đi qua, tiếng động nhỏ dần rồi mất hẳn. Tôi ngước nhìn lên kệ sách. Những cuốn sách nằm cạnh nhau, gáy cao gáy thấp, màu sắc khác nhau, như một thành phố thu nhỏ của những câu chuyện. Mỗi cuốn đều từng được mở ra ở một thời điểm nào đó, bởi một người nào đó, với một tâm trạng nào đó.</p>
    <p>Tôi nghĩ đến ông cụ giữ thư viện, đến quyển sổ bìa da và những dòng ghi chép tay. Tôi nghĩ đến Mai, cô bé đã đọc say sưa cuốn truyện bìa xanh. Tôi nghĩ đến người ký tên M. trong lá thư, và đến cả những người tôi chưa từng gặp nhưng sẽ còn đọc những cuốn sách này sau tôi. Có một sợi dây vô hình nối tất cả chúng tôi lại.</p>
    <p>Đồng hồ trên tường điểm mười một tiếng. Tôi đặt cuốn sách xuống, vươn vai rồi tắt ngọn đèn bàn. Căn phòng chìm vào bóng tối dịu nhẹ, chỉ còn ánh sáng mờ hắt qua cửa sổ. Tôi nằm xuống, nhắm mắt lại, và thấy những câu văn vừa đọc vẫn còn lẩn quẩn đâu đó trong đầu, như những vì sao nhỏ.</p>
    <p>Ngày mai, tôi sẽ mang cuốn sách đến thư viện trả. Có lẽ tôi sẽ mượn thêm một cuốn khác, rồi lại ngồi bên cửa sổ, đọc chậm và ghi lại những điều mình thích. Cuộc sống vẫn còn nhiều điều chưa biết, nhưng tôi tin rằng chỉ cần còn một cuốn sách đang chờ được mở, ngày mai vẫn sẽ có điều đáng mong đợi.</p>
    <p>Trước khi ngủ, tôi nghĩ đến câu trong lá thư: hãy cứ đọc tiếp. Tôi mỉm cười trong bóng tối. Ngày mai, tôi sẽ đọc tiếp. Và có lẽ, bạn cũng vậy.</p>`,
  },
]

async function writeEpub(fileName, book) {
  const chapters = book.chapters.map((chapter) => ({
    ...chapter,
    title: chapter.title,
  }))

  const zip = new JSZip()
  zip.file('mimetype', 'application/epub+zip', {
    compression: 'STORE',
    date: fixedDate,
  })

  const addText = (path, content) => {
    zip.file(path, content, { date: fixedDate })
  }

  addText('META-INF/container.xml', CONTAINER_XML)
  addText(
    'OEBPS/content.opf',
    packageDocument({
      title: book.title,
      author: book.author,
      language: book.language,
      identifier: book.identifier,
      chapters,
    }),
  )
  addText('OEBPS/nav.xhtml', navDocument(book.title, chapters))
  addText('OEBPS/toc.ncx', ncxDocument(book.title, chapters, book.identifier))
  addText('OEBPS/style.css', BOOK_CSS)

  for (const chapter of chapters) {
    addText(
      `OEBPS/${chapter.file}`,
      xhtmlDocument({
        title: `${chapter.title} — ${book.title}`,
        language: book.language,
        headExtra: chapter.headExtra || '',
        bodyAttrs: chapter.bodyAttrs || '',
        body: chapter.body,
      }),
    )
  }

  const bytes = await zip.generateAsync({
    type: 'uint8array',
    mimeType: 'application/epub+zip',
    compression: 'DEFLATE',
  })

  writeFileSync(resolve(outputDir, fileName), bytes)
  console.log(`Đã tạo public/test-books/${fileName} (${bytes.length} byte)`)
}

mkdirSync(outputDir, { recursive: true })

await writeEpub('thu-nghiem-script.epub', {
  title: 'Thử chặn script (an toàn)',
  author: 'Tủ Sách — tệp thử',
  language: 'vi',
  identifier: 'urn:uuid:6f3d1a52-6c2f-4a1e-9d0a-3f6d2f0b2002',
  chapters: scriptTestChapters,
})

await writeEpub('sach-mau.epub', {
  title: 'Một Ngày Ở Thư Viện Nhỏ',
  author: 'Tủ Sách biên soạn',
  language: 'vi',
  identifier: 'urn:uuid:8b1c7e44-2d5a-4f3b-a6c1-5e9a7b0d2001',
  chapters: sampleChapters,
})
