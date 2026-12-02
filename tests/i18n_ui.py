"""Language detection, the Settings choice, the phone notice and both languages on screen. Uses a development-state fixture; no AI."""
import json, os, sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root / 'work' / 'python'))
from playwright.sync_api import sync_playwright, expect

sys.stdout.reconfigure(encoding='utf-8')
for folder in ['work/temp', 'outputs']:
    (root / folder).mkdir(parents=True, exist_ok=True)
os.environ['TEMP'] = os.environ['TMP'] = str(root / 'work' / 'temp')
base = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:5173/'

TEXT = {
    'es': {'quote': 'El silencio no significa', 'settings': 'Ajustes y controles', 'title': 'Ajustes de la señal.', 'back': 'Volver',
           'objective': 'Reconstruye qué ocurrió', 'journal': 'Contrasta las fuentes.', 'terminal': 'Terminal ECHO', 'send': 'Enviar',
           'instruction': 'Tu instrucción', 'command': 'Verifica la cronología: copia, encierro, corte', 'rules': 'REGLAS LOCALES',
           'desktop': 'Necesitas un ordenador para jugar.', 'no_renderer': 'SIN RENDERER', 'needs_computer': 'requiere un ordenador', 'home': 'Volver al inicio',
           'proposal': 'Verificar cronología', 'tabs': ['Arquitectura', 'Eventos reales', 'Rendimiento', 'Privacidad y licencias', 'Decisiones']},
    'en': {'quote': 'Silence does not mean', 'settings': 'Settings and controls', 'title': 'Signal settings.', 'back': 'Back',
           'objective': 'Reconstruct what happened', 'journal': 'Compare the sources.', 'terminal': 'ECHO terminal', 'send': 'Send',
           'instruction': 'Your instruction', 'command': 'Verify the chronology: copy, lockdown, cut', 'rules': 'LOCAL RULES',
           'desktop': 'You need a computer to play.', 'no_renderer': 'NO RENDERER', 'needs_computer': 'requires a computer', 'home': 'Back to the start',
           'proposal': 'Verify chronology', 'tabs': ['Architecture', 'Real events', 'Performance', 'Privacy and licenses', 'Decisions']},
}

# Coherent checkpoint in the core, one step before verifying the chronology, built through the game's rules.
FIXTURE = '''async()=>{
  const {restoreSave,executeCommand}=await import('/src/game/progress.ts');
  const {escapeAction}=await import('/src/game/escape.ts');
  const {storyAction,updateStory,discover,DOCUMENTS}=await import('/src/game/story.ts');
  const {writeProgress}=await import('/src/game/persistence.ts');
  let p=restoreSave(null);
  const physical=(name,value='')=>{const r=escapeAction(name,value,p);if(!r.ok)throw Error(r.text);p=r.progress};
  physical('take','badge');physical('locker','1704');p={...p,cell:true};
  physical('use','cell:relay');physical('use','fuse:relay');physical('power','101');
  p=updateStory(executeCommand('unlock',p).progress,{zone:'lab',seenLab:true});
  physical('take','crank');physical('use','crank:cabinet');physical('use','lens:optics');physical('mirrors','001');physical('optics');
  p=storyAction('calibrate','243',p).progress;
  for(const id of Object.keys(DOCUMENTS))p=discover(p,id);
  p=updateStory(p,{zone:'core',seenCore:true});physical('use','wafer:reader');
  writeProgress(localStorage,{...p,story:{...p.story,escape:{...p.story.escape,events:['awakening','blackout','interference','security']}}});
}'''


def ready(page):
    expect(page.get_by_role('button', name='CONTINUE EXPERIENCE').or_(page.get_by_role('button', name='START EXPERIENCE'))).to_be_enabled(timeout=40000)


def stored(page, key):
    return page.evaluate('(key)=>localStorage.getItem(key)', key)


def fits(page, selector):
    """No element matched by the selector spills horizontally out of its own box."""
    return page.locator(selector).evaluate_all('(els)=>els.filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className+" :: "+el.textContent.slice(0,60))')


results = []
executable = os.environ.get('ECHO_BROWSER_PATH')
with sync_playwright() as runner:
    browser = runner.chromium.launch(**({'executable_path': executable} if executable else {'channel': 'chrome'}), headless=True)
    for locale, expected in [('es-ES', 'es'), ('es-419', 'es'), ('en-US', 'en'), ('en-GB', 'en'), ('fr-FR', 'es')]:
        context = browser.new_context(locale=locale, viewport={'width': 1280, 'height': 800}, reduced_motion='reduce')
        page = context.new_page()
        page.goto(base, wait_until='networkidle')
        expect(page.locator('html')).to_have_attribute('lang', expected)
        expect(page.locator('.intro-quote')).to_contain_text(TEXT[expected]['quote'])
        assert stored(page, 'echo.locale') is None
        results.append({'browserLocale': locale, 'shown': expected})
        context.close()

    # Phones get the desktop-only notice, in the language of the browser, with the same rule and fallback.
    for locale, expected in [('es-ES', 'es'), ('en-US', 'en'), ('fr-FR', 'es')]:
        context = browser.new_context(locale=locale, viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, reduced_motion='reduce')
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(base, wait_until='networkidle')
        t = TEXT[expected]
        expect(page.get_by_role('heading', name=t['desktop'])).to_be_visible()
        expect(page.locator('html')).to_have_attribute('lang', expected)
        assert page.locator('canvas').count() == 0
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.screenshot(path=str(root / 'outputs' / f'i18n-desktop-only-{locale}.png'), full_page=True)
        page.get_by_role('button', name='Behind the System', exact=False).tap()
        expect(page.locator('.architecture-caption')).to_contain_text(t['no_renderer'])
        page.get_by_role('tab', name=t['tabs'][2], exact=True).tap()
        expect(page.locator('.system-panel')).to_contain_text(t['needs_computer'])
        assert fits(page, 'dialog') == [], fits(page, 'dialog')
        page.get_by_role('button', name=t['home'], exact=True).tap()
        expect(page.get_by_role('heading', name=t['desktop'])).to_be_visible()
        assert not errors, errors
        results.append({'phoneLocale': locale, 'notice': expected})
        context.close()

    for start, other in [('en', 'es'), ('es', 'en')]:
        context = browser.new_context(locale='en-US' if start == 'en' else 'es-ES', viewport={'width': 1440, 'height': 900}, reduced_motion='reduce')
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('console', lambda message: errors.append(message.text) if message.type == 'error' else None)
        page.goto(base, wait_until='networkidle')
        ready(page)
        page.screenshot(path=str(root / 'outputs' / f'i18n-intro-{start}.png'))
        # Longer or shorter copy must not push the title screen into the footer.
        for width, height in [(1280, 720), (1440, 900)]:
            page.set_viewport_size({'width': width, 'height': height})
            footer = page.locator('.footer').bounding_box()
            for selector in ['.start-button', '.system-entry', '.intro-controls']:
                box = page.locator(selector).bounding_box()
                assert box['y'] + box['height'] <= footer['y'] + 1, (start, width, height, selector, box, footer)
        page.evaluate(FIXTURE)
        save = stored(page, 'echo.awakening.v1')

        # Manual choice from Settings: applies at once, survives a reload and leaves the save untouched.
        page.reload(wait_until='networkidle')
        ready(page)
        page.get_by_role('button', name=TEXT[start]['settings'], exact=True).click()
        page.get_by_label('Language', exact=False).select_option(other)
        t = TEXT[other]
        expect(page.get_by_role('heading', name=t['title'])).to_be_visible()
        expect(page.locator('html')).to_have_attribute('lang', other)
        page.screenshot(path=str(root / 'outputs' / f'i18n-settings-{other}.png'))
        assert stored(page, 'echo.locale') == other and stored(page, 'echo.awakening.v1') == save
        assert fits(page, 'dialog') == [], fits(page, 'dialog')
        page.reload(wait_until='networkidle')
        ready(page)
        expect(page.locator('.intro-quote')).to_contain_text(t['quote'])
        page.get_by_role('button', name=t['settings'], exact=True).click()
        page.get_by_label('Camera' if other == 'en' else 'Control de cámara', exact=False).select_option('drag')
        page.get_by_role('button', name=t['back'], exact=True).click()

        # In game: HUD and scene signs, journal, terminal command with its proposal.
        page.get_by_role('button', name='CONTINUE EXPERIENCE').click()
        expect(page.locator('.objective')).to_contain_text(t['objective'])
        page.wait_for_function("!document.querySelector('.loading-status')", timeout=40000)
        page.wait_for_timeout(1500)
        page.screenshot(path=str(root / 'outputs' / f'i18n-hud-{other}.png'))
        spill = fits(page, '.topbar, .objective, .footer, .journal-access, .game-controls, .inventory-indicator, .echo-message')
        assert spill == [], spill
        page.keyboard.press('j')
        expect(page.get_by_role('heading', name=t['journal'])).to_be_visible()
        page.screenshot(path=str(root / 'outputs' / f'i18n-journal-{other}.png'))
        assert fits(page, 'dialog') == [], fits(page, 'dialog')
        page.keyboard.press('Escape')
        page.evaluate("async()=>{const {useGame}=await import('/src/game/store.ts');useGame.getState().set({phase:'terminal',activeTerminal:'core'})}")
        expect(page.get_by_role('dialog', name=t['terminal'])).to_be_visible()
        page.get_by_label(t['instruction']).fill(t['command'])
        page.get_by_role('button', name=t['send'], exact=True).click()
        expect(page.locator('.ai-answer')).to_contain_text(t['rules'])
        expect(page.locator('.ai-proposal strong')).to_have_text(t['proposal'])
        page.locator('.ai-answer').scroll_into_view_if_needed()
        page.screenshot(path=str(root / 'outputs' / f'i18n-terminal-{other}.png'))
        assert fits(page, 'dialog') == [], fits(page, 'dialog')
        page.keyboard.press('Escape')

        page.get_by_role('button', name=t['settings'], exact=True).click()
        page.get_by_role('button', name='Behind the System ↗').click()
        for index, name in enumerate(t['tabs']):
            page.get_by_role('tab', name=name, exact=True).click()
            page.wait_for_timeout(200)
            page.screenshot(path=str(root / 'outputs' / f'i18n-behind-{index}-{other}.png'))
            assert fits(page, 'dialog') == [], (name, fits(page, 'dialog'))
        assert not errors, errors
        results.append({'switched': f'{start} -> {other}', 'persisted': True, 'saveUnchanged': True})
        context.close()
    browser.close()
(root / 'outputs' / 'I18N-UI.json').write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps({'status': 'PASS', 'results': results}, ensure_ascii=False))
