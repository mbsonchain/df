// Exercise the shared Network shell in headless Chrome with the real styles.
// The extra document padding is deliberate. Mobile Safari uses it to paint
// the print behind its bars. Only the inner icon grid must have zero scroll.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const styles = ['skeleton', 'paged-content', 'network-entrance', 'network-archive']
  .map(name => readFileSync(new URL('../app/styles/' + name + '.css', import.meta.url), 'utf8'))
  .join('\n');
const root = readFileSync(new URL('../app/root.tsx', import.meta.url), 'utf8');
const printStyle = root.match(/<style nonce=\{nonce\}>\{`(html\.network-canvas[^`]+)`\}<\/style>/)?.[1];
assert.ok(printStyle?.includes('${desertGoldPrint}'), 'missing document wallpaper');
const icons = [
  'GHOST TOWN', 'field notes', 'anarchia',
  'Rebirth.pdf', 'CONAMORE', 'fascism.pdf',
  'roma 23.09.26', 'sketches', 'speranza', 'throwaways', 'camporella boardwalk',
  'facce', 'waimea', 'the new hollywood', 'birth', 'rebirth', 'hollywood beach',
  'freetown 01.03.25', 'birds', 'freetown sunset', 'camporella centrale',
  'open city 19.10.25', 'greenpoint 13.06.26', 'the leap of faith', 'hollywood.pdf',
].map(label => `<button class="desk-file" type="button"><span class="desk-art"></span><span class="desk-name">${label === 'hollywood.pdf' ? 'hollywood<span class="desk-extension">.pdf</span>' : label}</span></button>`).join('');
const fixture = `<!doctype html>
<html class="network-canvas" data-network-sheet>
<head><style>${printStyle.replace('${desertGoldPrint}', '/formal-street-vegetato-repeat.svg')}</style><style>${styles}</style></head>
<body>
  <div class="network-sheet">
    <div class="network-scenery"></div>
    <div class="site-shell has-desert-backdrop is-desert-archive is-inside is-network">
      <div class="world-clock"></div>
      <header class="site-header compact-header"></header>
      <main id="main" tabindex="-1">
        <section class="network-page network-archive-page">
          <div class="network-desktop">${icons}</div>
        </section>
      </main>
      <footer class="site-footer">
        <nav class="view-toggle view-toggle-network"><a>view one</a><a>view all</a></nav>
      </footer>
    </div>
  </div>
</body></html>`;

function measure(source) {
  const results = [];
  const rect = element => element.getBoundingClientRect();
  const near = (a, b) => Math.abs(a - b) < 1.1;
  for (const [width, height, instagram] of [
    [320,480], [320,568], [375,667], [390,664], [393,695], [393,695,true],
    [393,852], [402,740], [430,932], [430,932,true], [568,256], [667,375], [760,415], [320,440], [520,320], [760,520], [900,729], [1363,936], [768,1024], [1024,768], [1440,900],
  ]) {
    const key = width + 'x' + height + (instagram ? '-ig' : '');
    function check(ok, label) {
      if (!ok) throw Error(key + ' ' + label);
    }
    const frame = document.createElement('iframe');
    frame.width = width;
    frame.height = height;
    document.body.append(frame);
    const doc = frame.contentDocument;
    doc.open();
    doc.write(source);
    doc.close();
    if (instagram) doc.documentElement.setAttribute('data-instagram', '');
    const win = frame.contentWindow;
    const style = element => win.getComputedStyle(element);
    const main = doc.querySelector('main');
    const sheet = doc.querySelector('.network-sheet');
    const print = doc.querySelector('.network-scenery');
    const grid = doc.querySelector('.network-desktop');

    function backdrop(align = true) {
      // Mirror NetworkSheet.alignSheet on load and on each view switch.
      if (align) win.scrollTo(0, sheet.offsetTop);
      const page = rect(sheet);
      const paper = rect(print);
      check(near(page.top, 0) && near(page.bottom, height), 'sheet alignment');
      check(sheet.offsetTop >= 130 && paper.top <= -129 && paper.bottom >= height + 129,
        'wallpaper clipped behind browser bars');
      check(style(print).backgroundImage !== 'none', 'missing wallpaper');
      check(style(doc.documentElement).backgroundImage === style(print).backgroundImage &&
        style(doc.body).backgroundColor === 'rgba(0, 0, 0, 0)', 'solid color behind sheet');
      check(style(print).imageRendering === 'pixelated', 'smoothed mobile print');
      check(style(main).imageRendering === 'auto', 'pixelated photo rendering');
      return [sheet.offsetTop, paper.top, paper.bottom, style(print).backgroundPosition].join('/');
    }

    function checkOpen(dialog) {
      const close = dialog.querySelector('.file-close');
      close.focus({preventScroll: true});
      check(doc.activeElement === close && style(close).outlineStyle === 'none' &&
        style(close).boxShadow === 'none' && style(close).borderTopWidth === '0px', 'boxed close button');
      check(style(close).textDecorationLine === 'none', 'underlined close button');
      check(win.getComputedStyle(dialog, '::backdrop').display === 'none', 'modal obscures Safari wallpaper');
      check(style(dialog).position === 'absolute' && near(rect(dialog).top, 0) &&
        near(rect(dialog).bottom, height), 'outside tap area shifted');
      if (width <= 760) backdrop(false);
    }

    function checkIcons() {
      const tiles = Array.from(grid.children, rect);
      check(tiles.length === 25, 'missing file');
      for (let i = 0; i < tiles.length; i++) {
        const tile = tiles[i];
        const label = rect(grid.children[i].lastElementChild);
        if (grid.children[i].querySelector('.desk-extension')) {
          const name = grid.children[i].lastElementChild;
          check(name.scrollWidth <= tile.width + 1, 'Hollywood filename too wide');
          if (width <= 760) check(style(name.lastElementChild).display === 'block', 'mobile PDF suffix');
        }
        check(label.top >= tile.top - 1 && label.bottom <= tile.bottom + 1, 'filename too tall ' + i);
        check(label.left >= tile.left - 1 && label.right <= tile.right + 1, 'filename outside tile');
        for (const other of tiles.slice(i + 1)) {
          check(tile.right <= other.left + 1 || other.right <= tile.left + 1 ||
            tile.bottom <= other.top + 1 || other.bottom <= tile.top + 1, 'overlapping icons');
        }
      }
    }
    // Measure both sides of the transition. A longer caption used to enlarge
    // the dialog's grid row and move the cover when opening a project.
    function checkProjects() {
      const feed = doc.createElement('div');
      feed.className = 'desert-feed';
      feed.tabIndex = 0;
      grid.replaceWith(feed);
      for (const kind of ['film', 'app']) {
        const media = 'network-image network-image-' + kind;
        const preview = '<button class="' + media + '"></button>';
        const expanded = '<a class="' + media + '" href="#"><img alt=""></a>';
        feed.innerHTML = '<article class="desert-entry" data-kind="' + kind + '">' +
          '<div class="network-project">' + preview + '<div class="project-copy"><h2>project</h2></div></div></article>';
        feed.focus({preventScroll: true});
        check(style(feed).outlineStyle === 'none', 'full-width feed focus outline');
        const before = rect(feed.querySelector('.network-image'));
        const dialog = doc.createElement('dialog');
        dialog.className = 'network-window';
        dialog.dataset.view = kind;
        const box = rect(main);
        for (const key of ['top', 'left', 'width', 'height']) {
          dialog.style.setProperty('--stage-' + key, box[key] + 'px');
        }
        dialog.innerHTML = '<div class="network-project is-open"><div class="project-heading">' +
          '<button class="file-close">×</button><span>from strikeout studios</span></div>' + expanded +
          '<div class="project-copy">' + (kind === 'app'
            ? '<h2>visit CONAMORE</h2><p>Explore the Free Territory of CONAMORE. Brought to you by the CONAMORE Board of Tourism and sponsored by the US Company.'
            : '<h2>GHOST TOWN</h2><p>A short film and reminder to live in the present. Directed, edited, and mixed by Matteo Alessandro Salvadei. Runtime 13:41. Watch now on Strikeout.') +
          '</p></div></div>';
        feed.after(dialog);
        dialog.style.setProperty('--window-y', win.scrollY + 'px');
        dialog.showModal();
        checkOpen(dialog);
        dialog.focus({preventScroll: true});
        check(style(dialog).outlineStyle === 'none', 'full-width dialog focus outline');
        const after = rect(dialog.querySelector('a.network-image'));
        const heading = rect(dialog.querySelector('.project-heading span'));
        check(heading.width > 0 && heading.top >= box.top - 1 && heading.right <= box.right + 1,
          'hidden or cropped studio credit');
        for (const key of ['top', 'left', 'width', 'height']) {
          check(before[key] > 0 && near(before[key], after[key]),
            kind + ' ' + key + ' shifted from ' + before[key] + ' to ' + after[key]);
        }
        dialog.close();
        dialog.remove();
        if (width <= 760) backdrop(false);
        check(style(feed).outlineStyle === 'none', 'restored focus outline');
      }
      feed.replaceWith(grid);
    }
    function checkPhoto() {
      const box = rect(main);
      const dialog = doc.createElement('dialog');
      dialog.className = 'network-window';
      dialog.dataset.view = 'picture';
      for (const key of ['top', 'left', 'width', 'height']) {
        dialog.style.setProperty('--stage-' + key, box[key] + 'px');
      }
      dialog.innerHTML = '<div class="file-photo"><figure class="network-preview">' +
        '<div class="network-image network-image-picture"><img alt=""><button class="file-close">×</button></div>' +
        '<figcaption class="preview-title">camporella boardwalk</figcaption></figure></div>';
      grid.after(dialog);
      dialog.style.setProperty('--window-y', win.scrollY + 'px');
      dialog.showModal();
      checkOpen(dialog);
      for (const name of ['anarchia', 'speranza', 'camporella-boardwalk', 'facce', 'waimea', 'new-hollywood', 'freetown-sunset', 'the-leap-of-faith']) {
        const landscape = ['camporella-boardwalk', 'facce', 'waimea', 'new-hollywood', 'freetown-sunset', 'speranza'].includes(name);
        const ratio = name === 'the-leap-of-faith' ? 3/4 : landscape ? 4/3 : 1;
        dialog.querySelector('img').dataset.file = name;
        const image = style(dialog.querySelector('img'));
        if (name === 'camporella-boardwalk') check(image.objectFit === 'contain', 'boardwalk crop');
        if (name === 'speranza') check(image.filter === 'none' && image.objectFit === 'contain', 'Speranza framing and brightness');
        if (name === 'the-leap-of-faith') check(image.objectFit === 'cover' && image.objectPosition === '8% 50%', 'cliff photo crop');
        const photo = rect(dialog.querySelector('.network-image'));
        const close = rect(dialog.querySelector('button'));
        const caption = rect(dialog.querySelector('figcaption'));
        check(near(photo.width, photo.height * ratio) && photo.width > 0, name + ' proportions');
        check(close.top >= box.top && close.left >= box.left && caption.bottom <= box.bottom &&
          photo.right <= box.right, 'photo or controls clipped');
        check(near(photo.left + photo.width / 2, box.left + box.width / 2) &&
          near(photo.top + photo.height / 2, box.top + box.height / 2), name + ' off-center');
      }
      // Check the actual bounds after rotation, including the two vertical
      // frames stored sideways and both orientations of Greenpoint video.
      dialog.dataset.view = 'inside';
      for (const [kind, shape, clockwise] of [
        ['picture', 'landscape'], ['picture', 'portrait'], ['picture', 'portrait', true],
        ['clip', 'landscape'], ['clip', 'portrait'],
      ]) {
        const media = kind === 'clip' ? '<video autoplay muted loop playsinline></video>' : '<img class="' + (clockwise ? 'frame-clockwise' : '') + '" alt="">';
        dialog.innerHTML = '<div class="file-photo"><figure class="network-preview">' +
          '<div class="network-image network-image-' + kind + '" data-frame="' + shape + '">' + media +
          '<button class="file-close">×</button></div><figcaption class="preview-title">camporella centrale / P1000180</figcaption></figure>' +
          '<div class="photo-controls"><button>←</button><span>6 / 88</span><button>→</button></div></div>';
        checkOpen(dialog);
        const bounds = rect(dialog.querySelector('.network-image'));
        const visual = rect(dialog.querySelector('img, video'));
        check(style(dialog.querySelector('img, video')).objectFit === 'contain', kind + ' cropped in folder');
        if (kind === 'clip') check(style(dialog.querySelector('video')).pointerEvents === 'none', 'clip steals swipes');
        const close = rect(dialog.querySelector('.file-close'));
        const controls = rect(dialog.querySelector('.photo-controls'));
        const caption = rect(dialog.querySelector('figcaption'));
        check(bounds.width > 0 && bounds.height > 0 &&
          near(bounds.width, bounds.height * (shape === 'portrait' ? 3/4 : 4/3)), kind + ' ' + shape + ' aspect ratio');
        check(near(bounds.width, visual.width) && near(bounds.height, visual.height), kind + ' media clipped');
        check(close.top >= box.top - 1 && close.left >= box.left - 1 &&
          Math.max(visual.bottom, caption.bottom) <= controls.top + 1, kind + ' overlaps controls');
      }

      for (const kind of ['pdf', 'folder']) {
        dialog.dataset.view = kind;
        dialog.innerHTML = '<div class="desk-window"><header><button class="file-close">×</button></header></div>';
        checkOpen(dialog);
      }
      dialog.close();
      dialog.remove();
      if (width <= 760) backdrop(false);
    }
    checkIcons();
    if (width > 760) {
      check(style(print).imageRendering === 'auto', 'desktop print changed');
      const [first, second] = [...grid.children].map(rect);
      check(style(grid).gridTemplateColumns.split(' ').length === 9 &&
        first.top < second.top && second.left < first.left, 'desktop scatter');
      checkPhoto();
      checkProjects();
    } else {
      const original = backdrop();
      const area = rect(main);
      const entries = [...grid.children];
      const boxes = entries.map(rect);
      const art = entries.map(item => rect(item.firstElementChild));
      const labels = entries.map(item => rect(item.lastElementChild));
      // On a 568×256 screen the remaining 130px fit three 43⅓px rows.
      const rowLengths = width >= 520 && area.height <= 310 ? [9, 9, 7]
        : width >= 520 || (width >= 390 && area.height < 260) ? [7, 7, 7, 4] : [5, 5, 5, 5, 5];
      main.focus({preventScroll:true});
      check(style(main).outlineStyle === 'none', 'full-width outline');
      grid.scrollTop = 100;
      check(grid.scrollTop === 0 && grid.scrollHeight <= grid.clientHeight + 1 &&
        grid.scrollWidth <= grid.clientWidth + 1, 'grid overflow');
      check(style(grid).touchAction === 'pinch-zoom', 'grid accepts panning');
      const lift = width <= height && area.height > 310 ? Math.min(height * .025, 22) : 0;
      const center = (boxes[0].top + boxes.at(-1).bottom) / 2;
      check(near(center, area.top + area.height / 2 - lift), 'incorrect grid height adjustment');
      check(boxes[0].top >= area.top - 1 && boxes.at(-1).bottom <= area.bottom + 1,
        'tap targets outside available space');
      let first = 0;
      for (const length of rowLengths) {
        const last = first + length - 1;
        check(near(boxes[first].left - area.left, area.right - boxes[last].right), 'row off-center');
        for (let i = first; i <= last; i++) {
          check(near(boxes[i].width, boxes[0].width) && near(boxes[i].height, boxes[0].height),
            'unequal tap targets');
          check(near(art[i].top, art[first].top) && near(labels[i].top, labels[first].top), 'uneven row');
          check(art[i].top >= boxes[i].top - 1 && labels[i].bottom <= boxes[i].bottom + 1 &&
            art[i].width > 17 && boxes[i].height >= Math.min(44, area.height / rowLengths.length) - .1, 'cropped icon or label');
        }
        first += length;
      }
      check(first === entries.length, 'unexpected item count');

      const feed = doc.createElement('div');
      feed.className = 'desert-feed';
      feed.tabIndex = 0;
      feed.innerHTML = '<article class="desert-entry"></article>'.repeat(2);
      grid.replaceWith(feed);
      check(backdrop() === original, 'wallpaper changes in View One');
      check(near(rect(feed).height, area.height), 'View All spacing leaked into View One');
      feed.focus({preventScroll:true});
      check(style(feed).outlineStyle === 'none', 'feed outline');
      feed.scrollTop = feed.clientHeight;
      check(feed.scrollTop > 0 && style(feed).overflowY === 'auto', 'View One blocked');
      feed.replaceWith(grid);
      check(backdrop() === original && near(rect(grid.firstElementChild).top, boxes[0].top),
        'wallpaper or icons shift on return');
      checkPhoto();
      checkProjects();

      main.parentElement.classList.remove('is-desert-archive');
      main.innerHTML = '<section class="network-page desert-camo"><div class="network-end-card">FORMAL</div><a href="#">join</a></section>';
      main.querySelector('a').focus();
      main.focus();
      check(style(main).outlineStyle === 'none', 'end card outline');
    }
    results.push(key);
    frame.remove();
  }
  return results.join(' ');
}

const temp = mkdtempSync(join(tmpdir(), 'network-layout-'));
try {
  const html = `<!doctype html>
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
    <body><script>
      try { document.body.textContent = 'OK ' + (${measure})(${JSON.stringify(fixture)}); }
      catch (error) { document.body.textContent = 'FAIL ' + error.message; }
    </script>`;
  const file = join(temp, 'network.html');
  writeFileSync(file, html);
  const dom = execFileSync('google-chrome', [
    '--headless', '--disable-gpu', '--disable-background-networking', '--no-first-run',
    '--force-device-scale-factor=3',
    '--user-data-dir=' + join(temp, 'profile'), '--dump-dom', pathToFileURL(file).href,
  ], {encoding:'utf8', timeout:45000, stdio:['ignore','pipe','pipe']});
  const result = dom.match(/<body>([^<]+)/)?.[1];
  console.log('Network CSS checks:', result?.slice(0,350));
  assert.ok(result?.startsWith('OK ') && result.includes('1363x936'), 'Network layout check failed');
} finally {
  rmSync(temp, {force:true, recursive:true});
}
