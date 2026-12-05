"""Regressão do palco, do acervo e dos roteiros em duas janelas Chromium reais."""
import json
import os
import threading
import unittest
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]


class QuietServer(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.endswith("/index.html"):
            self.send_response(301)
            self.send_header("Location", "./")
            self.end_headers()
            return
        super().do_GET()

    def log_message(self, *args):
        pass


def edition(name):
    return [{"chapters": [[f"{name} livro {book} capítulo {ch} verso {v}" for v in range(1, 21)]
                          for ch in range(1, 5)]} for book in range(1, 67)]


class OperatorTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietServer, directory=ROOT.parent))
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.server.server_port}/{ROOT.name}/"
        cls.driver = sync_playwright().start()
        cls.browser = cls.driver.chromium.launch(executable_path=os.getenv("CHROMIUM_BINARY") or None,
                                                 args=["--no-sandbox","--disable-dev-shm-usage"])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.driver.stop()
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self):
        self.ctx = self.browser.new_context(viewport={"width": 1366, "height": 768})
        self.errors = []
        self.ctx.on('page', lambda p: p.on('pageerror', lambda err: self.errors.append(str(err))))
        self.ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(
            json=edition(r.request.url.split('/')[-1][:3]), headers={'access-control-allow-origin':'*'}))
        self.page = self.ctx.new_page()
        self.page.goto(self.url)
        expect(self.page.locator('#bStatus')).to_contain_text('disponível offline')

    def tearDown(self):
        self.ctx.close()
        self.assertEqual(self.errors, [])

    def tab(self, name):
        self.page.locator(f'#tabs [data-tab="{name}"]').click()

    def output(self, panel=None):
        panel = panel or self.page
        expect(panel.locator('#projStatus')).to_contain_text('conectada')
        for page in self.ctx.pages:
            if page.url.split('#')[0].endswith('/projetor.html') and page.opener() == panel:
                return page
        self.fail('Projeção não foi aberta ao entrar no site.')


    def hymn(self, n, live=False):
        self.tab('harpa')
        button = self.page.locator(f'#pane-harpa .tile[data-k="{n}"]')
        button.click()
        if live: self.page.locator('[data-a="proj"]').click()

    def test_preparation_and_reconnect(self):
        screen = self.output()
        self.hymn(1, True)
        live_text = screen.locator('.content .txt')
        expect(screen.locator('.ref')).to_contain_text('Harpa Cristã 1 ')
        first = live_text.text_content()
        self.page.locator('#pane-harpa .tile[data-k="2"]').click(modifiers=['Shift'])
        expect(live_text).to_have_text(first)
        self.page.locator('#cNext').click()
        expect(live_text).not_to_have_text(first)
        expect(screen.locator('.ref')).to_contain_text('Harpa Cristã 1 ')
        live = live_text.text_content()
        self.page.reload()
        expect(self.page.locator('#projStatus')).to_contain_text('conectada')
        expect(self.page.locator('#preview .txt')).to_have_text(live)
        self.page.locator('#cPrev').click()
        expect(live_text).to_have_text(first)
        screen.keyboard.press('b')
        expect(screen.locator('.cover')).to_have_class('cover on')
        screen.keyboard.press('Escape')
        expect(live_text).to_have_count(0)

    def test_separate_operators(self):
        first = self.output()
        self.hymn(1, True)
        second = self.ctx.new_page()
        second.goto(self.url)
        second.locator('#cWhite').click()
        other = self.output(second)
        expect(other.locator('.cover')).to_have_class('cover on white')
        expect(first.locator('.cover')).to_have_class('cover')
        expect(first.locator('.ref')).to_contain_text('Harpa Cristã 1 ')

    def test_bible_keyboard_range_and_invalid_reference(self):
        self.page.keyboard.press('F2')
        book = self.page.locator('#bqmIn')
        book.fill('s')
        book.press('ArrowDown')
        book.press('Enter')
        inputs = self.page.locator('.kq-fields input')
        inputs.nth(1).press('ArrowDown')
        inputs.nth(1).press('Enter')
        expect(self.page.locator('#preview .txt')).to_have_count(0)
        inputs.nth(2).fill('2-3')
        inputs.nth(2).press('Enter')
        expect(self.page.locator('#kqPreview')).to_contain_text('Salmos 1:2-3')
        expect(self.output().locator('.txt')).to_have_count(0)
        inputs.nth(2).press('Enter')
        expect(self.page.locator('#preview .ref')).to_contain_text('Salmos 1:2-3')
        ref = self.page.locator('#bRef')
        ref.fill('Jo 3:999')
        ref.press('Enter')
        expect(self.page.locator('#preview .ref')).to_contain_text('Salmos 1:2-3')
        self.page.locator('#bCmp').click()
        expect(self.page.locator('#preview .block')).to_have_count(2)

    def test_song_editor_and_repertoire_file(self):
        self.tab('louvores')
        self.page.locator('[data-t="new"]').click()
        self.page.locator('#sT').fill('Ensaio')
        self.page.locator('#sL').fill('Primeira estrofe\n\nSegunda estrofe')
        self.page.locator('#sSave').click()
        expect(self.page.locator('#autoCard')).to_be_hidden()
        self.page.locator('[data-a="dep-add"]').click()
        self.page.locator('[data-dest="culto"]').click()
        self.tab('departamentos')
        expect(self.page.locator('.dep-item-label strong')).to_have_text('Ensaio')
        with self.page.expect_download() as download:
            self.page.locator('[data-file="export"]').click()
        data = json.loads(Path(download.value.path()).read_text('utf8'))
        self.assertEqual(len(data['groups']['culto']), 1)
        def load(payload):
            with self.page.expect_file_chooser() as chooser:
                self.page.locator('[data-file="import"]').click()
            chooser.value.set_files({'name':'roteiro.json', 'mimeType':'application/json',
                                     'buffer':json.dumps(payload).encode()})
        self.page.once('dialog',lambda dialog: dialog.accept())
        self.page.locator('[data-act="remove"]').click()
        expect(self.page.locator('.dep-item')).to_have_count(0)
        load(data)
        expect(self.page.locator('.dep-item')).to_have_count(1)
        load(data)
        expect(self.page.locator('#toast')).to_contain_text('importados')
        broken = json.loads(json.dumps(data))
        broken['groups']['culto'][0]['slides'] = []
        load(broken)
        expect(self.page.locator('#toast')).to_contain_text('Faltam slides')
        expect(self.page.locator('.dep-item')).to_have_count(1)
        self.page.reload()
        self.tab('departamentos')
        self.page.locator('[data-act="project"]').click()
        expect(self.page.locator('#preview .txt')).to_have_text('Primeira estrofe')

    def test_offline_cold_start_and_projector(self):
        self.page.wait_for_function('!!navigator.serviceWorker.controller')
        self.ctx.set_offline(True)
        self.page.reload()
        expect(self.page.locator('#offlineStatus')).to_contain_text('Operando offline')
        expect(self.page.locator('#bStatus')).to_contain_text('disponível offline')
        screen = self.output()
        self.hymn(1, True)
        expect(screen.locator('.ref')).to_contain_text('Harpa Cristã 1 ')

    def test_small_harpa_survives_reload(self):
        self.tab('harpa')
        with self.page.expect_file_chooser() as chooser:
            self.page.locator('#pane-harpa [data-t="imp"]').click()
        chooser.value.set_files(str(ROOT / 'dados' / 'harpa-modelo.json'))
        expect(self.page.locator('#pane-harpa .tile')).to_have_count(1)
        self.page.reload()
        self.tab('harpa')
        expect(self.page.locator('#pane-harpa .tile')).to_have_count(1)
        expect(self.page.locator('#pane-harpa .tile')).to_contain_text('exemplo')

    def test_v9_repertoire_migration(self):
        old = self.browser.new_context()
        try:
            old.add_init_script("""localStorage.setItem('ad-kasper:departamentos:v1', JSON.stringify({
              jovens: [{id:'antigo', type:'song', title:'Acervo v9', sourceId:'song:42',
                        slides:[{label:'Estrofe 1',blocks:[{text:'Conteúdo anterior'}]}]}]}));""")
            panel = old.new_page()
            panel.goto(self.url)
            panel.locator('[data-tab="departamentos"]').click()
            panel.locator('[data-group="jovens"]').click()
            expect(panel.locator('.dep-item-label strong')).to_have_text('Acervo v9')
            panel.locator('[data-act="project"]').click()
            expect(panel.locator('#preview .txt')).to_have_text('Conteúdo anterior')
        finally:
            old.close()

    def test_failed_song_write_keeps_editor(self):
        self.tab('louvores')
        self.page.locator('[data-t="new"]').click()
        self.page.locator('#sT').fill('Rascunho')
        self.page.locator('#sL').fill('Letra a recuperar')
        self.page.evaluate("""() => { Storage.prototype.setItem = () => { throw new DOMException('Limite','QuotaExceededError'); }; }""")
        self.page.locator('#sSave').click()
        expect(self.page.locator('#toast')).to_contain_text('Espaço insuficiente')
        expect(self.page.locator('#sL')).to_have_value('Letra a recuperar')

    def test_internet_lookup_and_save(self):
        song = {'id':42, 'trackName':'Cântico de ensaio','artistName':'Grupo de ensaio',
                'plainLyrics':'Uma letra original de ensaio\nDois\nTrês\nQuatro\nCinco', 'duration':100}
        self.ctx.route('https://lrclib.net/**', lambda r: r.fulfill(json=[song],
                       headers={'access-control-allow-origin':'*'}))
        self.ctx.route('https://www.karalyr.com/**', lambda r: r.fulfill(json=[],
                       headers={'access-control-allow-origin':'*'}))
        self.ctx.route('https://api.lyrics.ovh/**', lambda r: r.fulfill(json={'data':[]},
                       headers={'access-control-allow-origin':'*'}))
        self.tab('internet')
        self.page.locator('#iQuery').fill('grupo cânti')
        self.page.locator('#iGo').click()
        self.page.locator('#iList .tile').first.click()
        expect(self.page.locator('#iPreview pre')).to_have_text(song['plainLyrics'])
        expect(self.output().locator('.txt')).to_have_count(0)
        expect(self.page.locator('#autoCard')).to_be_visible()
        self.page.locator('[data-a="save"]').click()
        self.tab('louvores')
        tile = self.page.locator('#pane-louvores .tile')
        expect(tile).to_contain_text('Cântico de ensaio')
        tile.click()
        expect(self.page.locator('#autoCard')).to_be_visible()
        expect(self.page.locator('#railList .slide')).to_have_count(2)

    def test_missing_record_offers_explicit_verified_alternative(self):
        from urllib.parse import parse_qs, urlsplit
        headers = {'access-control-allow-origin':'*'}
        song = {'trackName':'Aos Pés da Cruz','artistName':'Kleber Lucas','plainLyrics':'Letra de teste'}
        def lrc(route):
            q = parse_qs(urlsplit(route.request.url).query)
            # A consulta ampla falha. A pesquisa por título encontra outra gravação.
            rows = [song] if q.get('track_name') == ['aos pes da cruz'] else []
            route.fulfill(json=rows, headers=headers)
        self.ctx.route('https://lrclib.net/**', lrc)
        self.ctx.route('https://www.karalyr.com/**',lambda r:r.fulfill(json=[],headers=headers))
        self.ctx.route('https://api.lyrics.ovh/**',lambda r:r.fulfill(json=(
            {'data':[{'title':'Aos Pés da Cruz','artist':{'name':'Baden Powell'}}]}
            if '/suggest/' in r.request.url else {}),headers=headers))
        self.tab('internet')
        self.page.locator('#iQuery').fill('aos pes da cruz')
        self.page.locator('#iGo').click()
        expect(self.page.locator('#iList > .tile')).to_contain_text('Kleber Lucas')
        self.page.locator('#iList summary').click()
        self.page.locator('#iList details .tile').click()
        expect(self.page.locator('#iPreview [data-send]')).to_be_disabled()
        self.page.locator('#iAlternatives button').click()
        expect(self.page.locator('#iPreview small')).to_have_text('Kleber Lucas')
        expect(self.page.locator('#iPreview pre')).to_have_text('Letra de teste')
        expect(self.output().locator('.txt')).to_have_count(0)

    def test_internet_recovers_selected_record_as_sources_arrive(self):
        pending = []
        attempts = []
        headers = {'access-control-allow-origin':'*'}
        def lrclib(route):
            if 'track_name=' in route.request.url:
                route.fulfill(json=[], headers=headers)
            elif not attempts:
                attempts.append(1)
                route.abort('connectionreset')
            else:
                pending.append(route)
        self.ctx.route('https://lrclib.net/**', lrclib)
        self.ctx.route('https://www.karalyr.com/**', lambda r:r.fulfill(json=[], headers=headers))
        self.ctx.route('https://api.lyrics.ovh/**', lambda r:r.fulfill(
            json={'data':[{'title':'Ensaio', 'artist':{'name':'Grupo & Coral'}}]}
            if '/suggest/' in r.request.url else {}, headers=headers))
        self.tab('internet')
        self.page.locator('#iQuery').fill('ensaio')
        self.page.locator('#iGo').click()
        self.page.locator('#iList summary').click()
        self.page.locator('#iList .tile').first.click()
        expect(self.page.locator('#iPreview [data-send]')).to_be_disabled()
        self.assertTrue(pending)
        pending[0].fulfill(json=[{'trackName':'Ensaio','artistName':'Grupo e Coral',
                                 'plainLyrics':'Primeira linha'}],headers=headers)
        expect(self.page.locator('#iPreview pre')).to_have_text('Primeira linha')
        expect(self.output().locator('.txt')).to_have_count(0)
        self.page.locator('#iPreview [data-send]').click()
        expect(self.output().locator('.txt')).to_have_text('Primeira linha')

    def test_automatic_starts_pauses_and_clears(self):
        self.hymn(1, True)
        self.page.locator('#autoBtn').click()
        self.page.wait_for_function('H.auto.running')
        original = self.page.locator('#preview .txt').text_content()
        self.page.locator('#cBlack').click()
        self.page.locator('#autoBtn').click()
        self.page.locator('#cBlack').click()
        expect(self.page.locator('#preview .txt')).to_have_text(original)
        self.page.locator('#cClear').click()
        self.assertFalse(self.page.evaluate('H.auto.running'))
    def test_output_preview_toggle_persists(self):
        screen = self.output()
        self.page.locator('#togglePreview').click()
        expect(self.page.locator('#preview')).to_be_hidden()
        self.hymn(1, True)
        expect(screen.locator('.ref')).to_contain_text('Harpa Cristã 1 ')
        self.page.reload()
        expect(self.page.locator('#preview')).to_be_hidden()
        expect(self.page.locator('#projStatus')).to_contain_text('conectada')
        self.page.locator('#togglePreview').click()
        expect(self.page.locator('#preview .ref')).to_contain_text('Harpa Cristã 1 ')

    def test_speed_and_bible_stop(self):
        expect(self.page.locator('#autoCard')).to_be_hidden()
        self.hymn(1,True)
        self.page.locator('#autoTempo [data-seconds="12"]').click()
        expect(self.page.locator('#autoSpeed')).to_have_text('12 s')
        self.page.locator('#autoTempo [data-seconds="5"]').click()
        expect(self.page.locator('#autoSpeed')).to_have_text('5 s')
        self.page.locator('#autoBtn').click()
        expect(self.page.locator('#autoStatus')).to_contain_text('Slide 2', timeout=7000)
        self.tab('biblia')
        self.page.locator('#bRef').fill('Jo 3:16')
        self.page.locator('#bRef').press('Enter')
        expect(self.page.locator('#kqPreview')).to_contain_text('João 3:16')
        expect(self.output().locator('.ref')).to_contain_text('Harpa Cristã')
        self.page.locator('#kqVerse').press('Enter')
        expect(self.page.locator('#preview .ref')).to_contain_text('João 3:16')
        expect(self.page.locator('#autoCard')).to_be_hidden()
        self.output().keyboard.press('a')
        self.assertFalse(self.page.evaluate('H.auto.running'))

    def test_quick_arrows_change_prepared_verse(self):
        screen = self.output()
        self.hymn(1,True)
        self.page.keyboard.press('F2')
        self.page.locator('#bqmIn').fill('Salmos')
        self.page.locator('#kqChapter').press('ArrowDown')
        self.page.locator('#kqChapter').press('ArrowRight')
        self.page.locator('#kqVerse').press('ArrowLeft')
        expect(self.page.locator('#kqChapter')).to_be_focused()
        self.page.locator('#kqChapter').press('ArrowLeft')
        expect(self.page.locator('#bqmIn')).to_be_focused()
        self.page.locator('#bqmIn').press('ArrowRight')
        self.page.locator('#kqChapter').press('ArrowRight')
        self.page.locator('#kqVerse').press('ArrowDown')
        self.page.locator('#kqVerse').press('Enter')
        expect(self.page.locator('#kqPreview')).to_contain_text('Salmos 1:1')
        self.page.locator('#kqVerse').press('ArrowDown')
        expect(self.page.locator('#kqPreview')).to_be_hidden()
        self.page.locator('#kqVerse').press('Enter')
        expect(screen.locator('.ref')).to_contain_text('Harpa Cristã 1 ')
        self.page.locator('#kqVerse').press('Enter')
        expect(screen.locator('.ref')).to_contain_text('Salmos 1:2')

    def test_quick_arrows_only_move_verse_once_chapter_is_confirmed(self):
        self.page.keyboard.press('F2')
        self.page.locator('#bqmIn').fill('Salmos')
        chapter, verse = self.page.locator('#kqChapter'), self.page.locator('#kqVerse')
        chapter.fill('2')
        chapter.press('Enter')
        verse.fill('3')
        # De volta ao campo do capítulo, ↑/↓ não alteram livro nem capítulo.
        verse.press('ArrowLeft')
        expect(chapter).to_be_focused()
        chapter.press('ArrowDown')
        expect(verse).to_have_value('4')
        expect(verse).to_be_focused()
        expect(chapter).to_have_value('2')
        expect(self.page.locator('#bqmIn')).to_have_value('Salmos')
        verse.press('ArrowUp')
        verse.press('ArrowUp')
        expect(verse).to_have_value('2')
        self.page.locator('#bqmIn').focus()
        self.page.locator('#bqmIn').press('ArrowUp')
        expect(verse).to_have_value('1')
        expect(chapter).to_have_value('2')
        expect(self.page.locator('#bqmIn')).to_have_value('Salmos')
        verse.press('ArrowUp')
        expect(verse).to_have_value('1')
        verse.press('Enter')
        expect(self.page.locator('#kqPreview')).to_contain_text('Salmos 2:1')

    def test_popup_retry_and_fullscreen_button(self):
        panel = self.ctx.new_page()
        panel.add_init_script("""(() => {
          const open = window.open.bind(window);
          window.open = (...args) => navigator.userActivation.isActive ? open(...args) : null;
        })();""")
        panel.goto(self.url)
        expect(panel.locator('#projStatus')).to_contain_text('Aguardando interação')
        panel.locator('[data-tab=harpa]').click()
        screen = self.output(panel)
        screen.bring_to_front()
        if not screen.evaluate('!!document.fullscreenElement'):
            screen.locator('#enterFullscreen').click()
        screen.wait_for_function('!!document.fullscreenElement')

    def test_desktop_pair_without_opener(self):
        token = '1234567890abcdef' * 2
        panel = self.ctx.new_page()
        panel.goto(self.url + '#desk=' + token)
        screen = self.ctx.new_page()
        screen.goto(self.url + 'projetor.html#desk=' + token)
        expect(panel.locator('#projStatus')).to_contain_text('conectada')
        panel.locator('#cWhite').click()
        expect(screen.locator('.cover')).to_have_class('cover on white')
        expect(self.output().locator('.cover')).to_have_class('cover')

    def test_file_output_verse_and_hymn_single_click(self):
        panel = self.ctx.new_page()
        panel.goto((ROOT / 'index.html').as_uri())
        screen = self.output(panel)
        panel.locator('#bVerses .num').first.click()
        expect(screen.locator('.ref')).to_contain_text('1:1')
        panel.locator('#tabs [data-tab=harpa]').click()
        panel.locator('#pane-harpa .tile[data-k="2"]').click()
        expect(screen.locator('.ref')).to_contain_text('Harpa Cristã 2 ')
        panel.reload()
        expect(panel.locator('#projStatus')).to_contain_text('conectada')
        panel.locator('#cBlack').click()
        expect(screen.locator('.cover')).to_have_class('cover on')

    def test_mobile_navigation(self):
        self.page.set_viewport_size({"width":390, "height":844})
        self.page.locator('#btnRailToggle').click()
        expect(self.page.locator('#sideRail')).to_have_class('rail open')
        self.page.locator('#btnRailClose').click()
        self.tab('departamentos')
        expect(self.page.locator('.dep-heading')).to_be_visible()
        self.assertTrue(self.page.evaluate('document.documentElement.scrollWidth <= innerWidth'))

if __name__ == '__main__':
    unittest.main()
