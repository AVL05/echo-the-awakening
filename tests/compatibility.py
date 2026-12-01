import os, sys, json
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8')
root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root / 'work' / 'python'))
from playwright.sync_api import sync_playwright, expect
(root / 'work' / 'temp').mkdir(parents=True, exist_ok=True)
(root / 'outputs').mkdir(exist_ok=True)
os.environ['TEMP'] = os.environ['TMP'] = str(root / 'work' / 'temp')
results = []
with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True, args=['--enable-unsafe-webgpu'])
    for name, query, init in [
        ('forced-webgl', '?renderer=webgl', ''),
        ('auto-fallback', '', "Object.defineProperty(navigator, 'gpu', {get: () => undefined})"),
        ('storage-denied', '', "Storage.prototype.getItem = () => { throw new DOMException('Denied','SecurityError') }; Storage.prototype.setItem = () => { throw new DOMException('Denied','SecurityError') }"),
    ]:
        print('CASE',name,flush=True)
        page = browser.new_page(locale='es-ES', viewport={'width':1440, 'height':900})
        page.set_default_timeout(15000)
        errors=[]; requests=[]
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda message: errors.append(message.text) if message.type == 'error' else None)
        page.on('request', lambda r: requests.append(r.url))
        if init: page.add_init_script(init)
        page.goto('http://127.0.0.1:5173/'+query, wait_until='networkidle')
        start = page.get_by_role('button', name='START EXPERIENCE')
        expect(start).to_be_enabled(timeout=20000)
        page.wait_for_timeout(1300)
        page.screenshot(path=str(root/'outputs'/f'echo-{name}.png'))
        if name != 'storage-denied': expect(page.locator('footer')).to_contain_text('WEBGL 2')
        page.get_by_role('button', name='Ajustes y controles').click()
        print(name,'settings',flush=True)
        page.get_by_label('Control de cámara').select_option('drag')
        page.keyboard.press('Escape')
        expect(page.get_by_role('dialog')).to_have_count(0)
        start.click()
        page.wait_for_timeout(350)
        expect(page.get_by_label('Objetivo actual')).to_be_visible()
        page.keyboard.press('Escape')
        expect(page.get_by_role('dialog')).to_be_visible()
        page.get_by_label('Calidad gráfica').select_option('low')
        print(name,'low quality',flush=True)
        page.get_by_role('button',name='Reanudar experiencia').click()
        expect(page.locator('footer')).to_contain_text('RENDIMIENTO')
        page.wait_for_timeout(300)
        if name == 'storage-denied':
            # Test the actual storage error handling, independently of walking the puzzle again.
            page.evaluate("async () => { const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname==='/src/game/store.ts').name; const {useGame} = await import(url); useGame.getState().save({...useGame.getState().progress,cell:true}) }")
            expect(page.locator('.save-warning')).to_contain_text('Guardado local no disponible')
        assert not errors, errors
        assert not [r for r in requests if not r.startswith(('http://127.0.0.1:5173','ws://127.0.0.1:5173','data:','blob:'))], requests
        results.append({'case':name,'status':'PASS','errors':errors})
        page.close()
        print(name,'PASS',flush=True)

    # Phones and tablets: the notice replaces the game. Nothing 3D or AI-related may be requested.
    heavy = ('/scene/', 'three.js', '@react-three', 'echo.worker', 'web-llm', 'huggingface')
    for name, size in [('phone', (390,844)), ('phone-landscape', (844,390)), ('tablet', (820,1180)), ('tablet-landscape', (1366,1024))]:
        print('CASE',name,flush=True)
        context = browser.new_context(locale='es-ES', viewport={'width':size[0],'height':size[1]}, is_mobile=True, has_touch=True, reduced_motion='reduce')
        page = context.new_page(); errors=[]; requests=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('request',lambda r:requests.append(r.url))
        page.goto('http://127.0.0.1:5173/',wait_until='networkidle')
        expect(page.get_by_role('heading',name='Necesitas un ordenador para jugar.')).to_be_visible()
        assert page.locator('canvas').count()==0
        assert page.get_by_role('button',name='START EXPERIENCE').count()==0
        assert page.get_by_role('button',name='Ajustes y controles').count()==0
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        # A full-page capture momentarily changes the emulated pointer; the notice must survive it.
        page.screenshot(path=str(root/'outputs'/f'desktop-only-{name}.png'),full_page=True)
        page.get_by_role('button',name='Behind the System',exact=False).tap()
        expect(page.get_by_role('dialog',name='Behind the System')).to_be_visible()
        expect(page.locator('.architecture-caption')).to_contain_text('SIN RENDERER')
        page.get_by_role('tab',name='Rendimiento',exact=True).tap()
        expect(page.locator('.system-panel')).to_contain_text('requiere un ordenador')
        assert page.locator('dialog').evaluate('(d)=>d.scrollWidth<=d.clientWidth+1')
        page.get_by_role('button',name='Volver al inicio',exact=True).tap()
        expect(page.get_by_role('heading',name='Necesitas un ordenador para jugar.')).to_be_visible()
        loaded=[r for r in requests if any(part in r for part in heavy)]
        assert not loaded, loaded
        assert not errors, errors
        results.append({'case':f'desktop-only-{name}','status':'PASS','errors':errors})
        context.close()

    # A computer with a touch screen keeps its mouse as primary pointer: touch support and a mobile agent are ignored.
    print('CASE touch-capable-computer',flush=True)
    page = browser.new_page(locale='es-ES', viewport={'width':1440,'height':900}, user_agent='Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Mobile Safari/537.36')
    page.add_init_script("Object.defineProperty(navigator,'maxTouchPoints',{get:()=>10}); window.ontouchstart=null")
    page.goto('http://127.0.0.1:5173/?renderer=webgl',wait_until='networkidle')
    assert page.evaluate("navigator.maxTouchPoints===10 && matchMedia('(pointer: fine)').matches")
    expect(page.get_by_role('button',name='START EXPERIENCE')).to_be_enabled(timeout=20000)
    expect(page.locator('canvas')).to_have_count(1)
    results.append({'case':'touch-capable-computer-emulated-signals','status':'PASS'})
    page.close()

    print(json.dumps(results,ensure_ascii=False,indent=2),flush=True)
    (root/'outputs'/'browser-checks.json').write_text(json.dumps(results,indent=2),encoding='utf-8')
    browser.close()
