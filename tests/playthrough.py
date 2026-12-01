import os, sys, json, math
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8')
root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root / 'work' / 'python'))
from playwright.sync_api import sync_playwright, expect
(root / 'work' / 'temp').mkdir(parents=True, exist_ok=True)
(root / 'outputs').mkdir(exist_ok=True)
os.environ['TEMP'] = os.environ['TMP'] = str(root / 'work' / 'temp')

with sync_playwright() as p:
    test_ai = os.environ.get('ECHO_TEST_AI') == '1'
    ending = os.environ.get('ECHO_ENDING', 'preserve')
    assert ending in ['preserve', 'erase']
    narrative_checks = []
    if test_ai:
        browser = p.chromium.launch_persistent_context(str(root/'work'/'echo-ai-browser'), locale='es-ES', channel='chrome', headless=True, viewport={'width':1440,'height':960}, device_scale_factor=1, args=['--enable-unsafe-webgpu'])
        page = browser.new_page()
    else:
        browser = p.chromium.launch(channel='chrome', headless=True, args=['--enable-unsafe-webgpu'])
        page = browser.new_page(locale='es-ES', viewport={'width': 1440, 'height': 960}, device_scale_factor=1)
    resume_checkpoint = os.environ.get('ECHO_TEST_RESUME_LAB') == '1'
    if resume_checkpoint:
        assert not test_ai, 'Resume uses a deterministic campaign checkpoint'
        checkpoint_raw = (root/'outputs'/'PHYSICAL-LAB-CHECKPOINT.json').read_text(encoding='utf-8')
        assert json.loads(checkpoint_raw)['story']['zone'] == 'lab'
        page.add_init_script('if(!sessionStorage.getItem("echo.qa.seeded")){localStorage.setItem("echo.awakening.v1",'+json.dumps(checkpoint_raw)+');sessionStorage.setItem("echo.qa.seeded","1")}')
    errors = []
    downloads=[]
    page.add_init_script('''(()=>{const Original=window.Worker;window.qaWorkerProgress=[];window.Worker=class extends Original{constructor(...args){super(...args);this.addEventListener('message',e=>{if(e.data.type==='progress'&&e.data.cached!==undefined)window.qaWorkerProgress.push({cached:e.data.cached,ms:performance.now()});});}}})()''')
    def record_request(request):
        from urllib.parse import urlparse
        parsed=urlparse(request.url)
        if parsed.hostname and parsed.hostname not in ['127.0.0.1', 'localhost'] and not parsed.hostname.endswith('.pages.dev'):
            downloads.append({'method':request.method,'host':parsed.hostname,'file':parsed.path.split('/')[-1]})
    page.on('request',record_request)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda message: errors.append(message.text) if message.type == 'error' else None)
    response=page.goto(sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:5173/', wait_until='networkidle')
    public=page.url.startswith('https://')
    if public:
        assert response.status==200
        assert "worker-src 'self' blob:" in response.headers.get('content-security-policy',''),response.headers
        assert response.headers.get('x-content-type-options')=='nosniff'
        assert page.evaluate('window.isSecureContext')
    if test_ai:
        page.evaluate("localStorage.removeItem('echo.awakening.v1'); localStorage.removeItem('echo.awakening.v1.backup')")
        page.reload(wait_until='networkidle')
    expect(page.get_by_role('button', name='CONTINUE EXPERIENCE' if resume_checkpoint else 'START EXPERIENCE')).to_be_enabled(timeout=30000)
    page.wait_for_timeout(1500)
    page.screenshot(path=str(root / 'outputs' / 'echo-intro.png'))
    print('RENDERER', page.locator('footer').inner_text(), flush=True)
    page.get_by_role('button', name='Ajustes y controles').click()
    page.get_by_label('Control de cámara').select_option('drag')
    page.get_by_role('button', name='Volver', exact=True).click()
    page.get_by_role('button', name='CONTINUE EXPERIENCE' if resume_checkpoint else 'START EXPERIENCE').click()
    page.wait_for_timeout(500)
    def bind_runtime():
        # Read-only access to actual state/camera; no public debug hooks or modified build.
        page.evaluate('''async()=>{
          const entries=performance.getEntriesByType('resource');
          const dev=entries.find(e=>new URL(e.name).pathname==='/src/game/store.ts');
          if(dev){
            window.qaGame=(await import(dev.name)).useGame;
            const fiber=await import(entries.find(e=>e.name.includes('/@react-three_fiber.js')).name);
            window.qaScene=fiber._roots.get(document.querySelector('canvas')).store;
          } else {
            const main=await import(document.querySelector('script[type="module"][src]').src);
            window.qaGame=Object.values(main).find(v=>typeof v==='function'&&typeof v.getState==='function'&&v.getState().progress&&v.getState().phase);
            const canvas=document.querySelector('canvas');
            const key=Object.keys(canvas).find(k=>k.startsWith('__reactFiber$'));
            let root;
            for(let f=canvas[key];f&&!root;f=f.return){
              for(const branch of [f,f.alternate]){
                for(let hook=branch?.memoizedState,n=0;hook&&n<100;hook=hook.next,n++){
                  const value=hook.memoizedState?.current;
                  if(value?.camera&&value?.scene&&value?.gl&&typeof value.get==='function'){root=value;break;}
                }
              }
            }
            if(!root||!window.qaGame)throw Error('Cannot bind read-only compiled camera/game state');
            window.qaScene={getState:root.get};
          }
        }''')
    bind_runtime()
    page.evaluate('''() => {
      const record = () => {
        let matrices;
        window.qaScene.getState().scene.traverse(o => { if(o.isInstancedMesh && o.count === 32 && o.material.emissiveIntensity > 0) matrices = Array.from(o.instanceMatrix.array); });
        return matrices;
      };
      window.qaReactorMatrices = record;
      window.qaReactorBefore = record();
    }''')

    def snapshot():
        return page.evaluate('''() => {
          const s = window.qaScene.getState(); const d = s.camera.getWorldDirection(s.camera.position.clone());
          return { p: s.camera.position.toArray(), d: d.toArray(), target: window.qaGame.getState().target, phase: window.qaGame.getState().phase };
        }''')

    def aim(x, y, z):
        for _ in range(8):
            s = snapshot(); px, py, pz = s['p']; dx, dy, dz = s['d']
            desired = math.atan2(-(x-px), -(z-pz)); actual = math.atan2(-dx, -dz)
            diff = (desired-actual+math.pi) % (math.pi*2)-math.pi
            pitch = math.atan2(y-py, math.hypot(x-px, z-pz)); current = math.asin(dy)
            mx = max(-450, min(450, -diff/.0022)); my = max(-300, min(300, -(pitch-current)/.0022))
            if abs(diff)<.005 and abs(pitch-current)<.005: return
            page.mouse.move(850, 400); page.mouse.down(); page.mouse.move(850+mx, 400+my, steps=3); page.mouse.up()
            page.wait_for_timeout(120)

    def skip_cinema():
        if snapshot()['phase'] == 'cinematic':
            page.wait_for_timeout(1200)
            page.screenshot(path=str(root/'outputs'/f'echo-cinema-{len(narrative_checks)}.png'))
            page.get_by_role('button',name='Omitir secuencia').click()
            page.wait_for_function("()=>qaGame.getState().phase !== 'cinematic'")
            narrative_checks.append('camera sequence rendered and skipped')

    def walk(x, z):
        for _ in range(50):
            skip_cinema()
            s = snapshot(); px, py, pz = s['p']; distance = math.hypot(x-px, z-pz)
            if distance < .12: print('WALK', round(px,2), round(pz,2), flush=True); return
            assert s['phase'] == 'playing', s
            aim(x, 1.7, z)
            page.keyboard.down('w'); page.wait_for_timeout(min(700, max(25, distance/3.15*850))); page.keyboard.up('w')
            page.wait_for_timeout(140)
        raise AssertionError(('stuck', x, z, snapshot()))

    def use_target(target, xyz):
        aim(*xyz)
        try:
            page.wait_for_function('(target) => window.qaGame.getState().target === target', arg=target, timeout=3000)
        except Exception:
            print('TARGET FAILURE', target, snapshot(), flush=True)
            page.screenshot(path=str(root/'outputs'/'escape-target-failure.png'))
            print('RAY HITS',page.evaluate('''()=>{const s=qaScene.getState(),r=new s.raycaster.constructor();r.setFromCamera({x:0,y:0},s.camera);return r.intersectObjects(s.scene.children,true).filter(h=>{for(let p=h.object;p;p=p.parent)if(!p.visible)return false;return true}).slice(0,8).map(h=>({distance:h.distance,interact:h.object.userData.interact,position:h.object.getWorldPosition(s.camera.position.clone()).toArray(),transparent:h.object.material?.transparent}))}'''),flush=True)
            raise
        page.keyboard.press('e'); page.wait_for_timeout(300)
        print('INTERACTION', target, flush=True)

    def read_record(id, xyz):
        use_target('doc:'+id, xyz)
        expect(page.get_by_role('dialog',name='Documento recuperado')).to_be_visible()
        page.get_by_role('button',name='Guardar y continuar').click()
        assert id in page.evaluate('qaGame.getState().progress.story.documents')

    def load_ai():
        started=page.evaluate('performance.now()')
        prior=page.evaluate('qaWorkerProgress.length')
        page.locator('.ai-load').click()
        expect(page.locator('[data-ai-status]')).to_have_attribute('data-ai-status','ready',timeout=250000)
        progress=page.evaluate('(prior)=>qaWorkerProgress.slice(prior)',prior)
        assert progress, 'Worker cache status missing'
        result={'modelLoadMs':page.evaluate('performance.now()')-started,'cacheHitAtStart':progress[0]['cached']}
        if os.environ.get('ECHO_REQUIRE_FRESH_MODEL')=='1' and not any(isinstance(c,dict) and 'modelLoadMs' in c for c in narrative_checks):
            assert result['cacheHitAtStart'] is False,result
        narrative_checks.append(result);print('MODEL LOAD',json.dumps(result),flush=True)

    def ai_action(text, name, value=None):
        page.get_by_label('Tu instrucción').fill(text)
        page.get_by_role('button',name='Enviar',exact=True).click()
        expect(page.locator('.ai-answer')).to_contain_text('INFERENCIA LOCAL REAL',timeout=65000)
        data=json.loads(page.locator('.ai-diagnostics pre').text_content())
        last=data['operations'][-1]
        assert last['origin']=='llm' and last['actions'][0]['name']==name,last
        if value is not None: assert last['actions'][0].get('value')==value,last
        page.get_by_role('button',name='Confirmar acción').click()
        assert page.get_by_role('button',name='Confirmar acción').count()==0
        narrative_checks.append({'real_inference':text,'action':last['actions'][0],'ms':last['elapsedMs']})

    if not resume_checkpoint:
        walk(-4,8)
        use_target('item:badge',(-6,1.3,8))
        walk(-5.5,4)
        use_target('escape:locker',(-5.5,1.5,2.2))
        page.get_by_label('Clave de cuatro cifras').fill('1704')
        page.get_by_role('button',name='Comprobar cierre',exact=True).click()
        page.get_by_role('button',name='Volver a la instalación',exact=True).click()
        use_target('cell',(-5.5,1.55,1.5))
        walk(-4,4);walk(-4,-6.5)
        read_record('shift',(-6.4,1.3,-6.5))
        walk(-4,4);walk(4,4);walk(5,8);walk(6.7,8.4)
        read_record('evacuation',(6.7,1.3,6.4))
        walk(5,8);walk(4,4);walk(5.8,1)
        use_target('relay',(5.8,1.5,-1.5))
        for item in ['Fusible cerámico', 'Celda de arranque']:
            page.get_by_role('button',name=item,exact=True).click()
            page.get_by_role('button',name='Usar en distribuidor de arranque',exact=True).click()
        page.get_by_label('Soporte vital',exact=False).check()
        page.get_by_label('Refrigeración',exact=False).check()
        page.get_by_role('button',name='Validar y energizar',exact=True).click()
        page.get_by_role('button',name='Volver a la instalación',exact=True).click()
        assert page.evaluate('JSON.stringify(qaReactorMatrices())===JSON.stringify(qaReactorBefore)')
        walk(4,1);walk(4,-4.5);walk(2.8,-4.5)
        use_target('terminal',(0,1.8,-4.5))
        page.get_by_role('button',name='Autorizar compuerta de salida').click()
        page.get_by_role('button',name='Cerrar enlace').click()
        walk(3,-7);walk(0,-8);walk(0,-18.7)
        assert page.evaluate('qaGame.getState().progress.story.zone')=='lab'
        assert not page.evaluate('qaGame.getState().progress.complete')
        walk(-3,-19);walk(-5.5,-18.5)
        read_record('manual',(-5.5,1.3,-20.5))
        walk(-3.8,-19);walk(4,-22);walk(5.6,-22)
        read_record('measurements',(5.6,1.3,-24))
        walk(3.8,-22);walk(3.8,-29)
        read_record('copy',(5.6,1.3,-29))
        page.wait_for_timeout(1100)
        page.screenshot(path=str(root/'outputs'/'echo-laboratory.png'))
        walk(3.8,-30.5);walk(4.5,-30.5)
        use_target('lab-terminal',(4.5,1.8,-32.5))
        page.get_by_role('button',name='Validar circuito',exact=True).click()
        expect(page.locator('.terminal-output')).to_contain_text('Consumo fuera de la medición actual')
        assert page.evaluate('qaGame.getState().progress.story.stats.mistakes')==1
        page.get_by_role('button',name='Solicitar una pista de ECHO',exact=True).click()
        expect(page.locator('.terminal-output')).to_contain_text('cualquier orden')
        page.get_by_role('button',name='Cerrar enlace').click()
        walk(3.8,-21.5);walk(-5.2,-21.5)
        for i,value in enumerate([2,4,3]):
            walk(-5.2,-22-i*5)
            aim(-7.2,1.5,-21.18-i*5)
            page.wait_for_function('(target)=>qaGame.getState().target===target',arg='valve:'+str(i))
            for _ in range(value): page.keyboard.press('r')
            assert page.evaluate('(i)=>qaGame.getState().progress.story.dials[i]',i)==value
            use_target('valve:'+str(i),(-7.2,1.5,-21.18-i*5))
            page.get_by_label('Unidades del regulador').select_option(str(value))
            page.get_by_role('button',name='Volver al laboratorio').click()
        if not test_ai:
            walk(-5.2,-23)
            use_target('lab-validator',(-7.2,1.2,-24.24))
            assert page.evaluate('qaGame.getState().progress.story.labSolved')
        walk(-4,-30.5);walk(2.7,-30.5);walk(2.7,-30.5);walk(4.5,-30.5)
        use_target('lab-terminal',(4.5,1.8,-32.5))
        if test_ai:
            load_ai()
            page.get_by_label('Tu instrucción').fill('Consulta el estado actual')
            page.get_by_role('button',name='Enviar',exact=True).click()
            expect(page.locator('[data-ai-status]')).to_have_attribute('data-ai-status','generating')
            expect(page.get_by_role('button',name='Enviar',exact=True)).to_be_disabled()
            page.get_by_role('button',name='Cancelar petición',exact=True).click()
            expect(page.locator('[data-ai-status]')).to_have_attribute('data-ai-status','off')
            assert not page.evaluate('qaGame.getState().progress.story.labSolved')
            assert page.get_by_role('button',name='Confirmar acción',exact=True).count()==0
            narrative_checks.append('real Worker cancellation during generation; no game action; concurrent submit disabled')
            load_ai()
            page.get_by_label('Tu instrucción').fill('Calibra los reguladores a dos de contención, cuatro de refrigeración y tres de análisis.')
            page.get_by_role('button',name='Enviar',exact=True).click()
            expect(page.locator('.ai-answer')).to_contain_text('INFERENCIA LOCAL REAL',timeout=65000)
            expect(page.get_by_role('button',name='Confirmar acción')).to_be_visible()
            page.locator('.ai-stop').click()
            expect(page.locator('[data-ai-status]')).to_have_attribute('data-ai-status','off')
            expect(page.locator('.ai-proposal')).to_have_count(0)
            assert page.get_by_role('button',name='Confirmar acción').count()==0
            assert not page.evaluate('qaGame.getState().progress.story.labSolved')
            narrative_checks.append('stopping real LLM removes pending unconfirmed proposal without executing it')
            load_ai()
            ai_action('Calibra los reguladores a dos de contención, cuatro de refrigeración y tres de análisis.','calibrate','243')
            ai_action('Ocultaste la verdad. Exijo control humano.','record_decision','confront')
        else:
            page.get_by_role('button',name='Confío en tu intención. Yo decidiré.',exact=True).click()
        assert page.evaluate('qaGame.getState().progress.story.labSolved') is True
        page.get_by_role('button',name='Cerrar enlace').click()
        # Reload from a genuine checkpoint, without modifying progress or camera.
        saved=page.evaluate('qaGame.getState().progress.story')
        page.reload(wait_until='networkidle')
        expect(page.get_by_role('button',name='CONTINUE EXPERIENCE')).to_be_enabled(timeout=30000)
        page.get_by_role('button',name='Ajustes y controles').click()
        page.get_by_label('Control de cámara').select_option('drag')
        page.get_by_role('button',name='Volver',exact=True).click()
        page.get_by_role('button',name='CONTINUE EXPERIENCE').click()
        page.wait_for_timeout(400)
        bind_runtime()
        restored=page.evaluate('qaGame.getState().progress.story')
        assert restored['documents']==saved['documents'] and restored['dials']==[2,4,3] and restored['labSolved']
        assert abs(snapshot()['p'][2]+18.7)<.2
        narrative_checks.append('laboratory save/reload and safe checkpoint PASS')
    (root/'outputs'/'PHYSICAL-LAB-CHECKPOINT.json').write_text(json.dumps(page.evaluate('qaGame.getState().progress')),encoding='utf-8')
    walk(-2.5,-20);walk(-3,-23)
    use_target('item:crank',(-4.3,1.4,-23))
    walk(-3,-20);walk(4,-19);walk(6.7,-18.5)
    use_target('escape:cabinet',(6.7,1.5,-20.7))
    page.get_by_role('button',name='Manivela de servicio',exact=True).click()
    page.get_by_role('button',name='Usar en armario de óptica',exact=True).click()
    page.get_by_role('button',name='Volver a la instalación',exact=True).click()
    walk(4,-19);walk(2.7,-23);walk(2.7,-30);walk(0,-31.5)
    use_target('escape:optics',(0,1.5,-33.8))
    page.get_by_role('button',name='Lente de verificación',exact=True).click()
    page.get_by_role('button',name='Usar en banco de verificación',exact=True).click()
    page.get_by_role('button',name='Volver a la instalación',exact=True).click()
    for i,xyz in enumerate([(-.3,2.1,-33.47),(-.3,2.55,-33.47)]):
        use_target('mirror:'+str(i),xyz)
    use_target('escape:optics',(0,1.5,-33.8))
    page.get_by_role('button',name='Verificar receptor',exact=True).click()
    page.get_by_role('button',name='Volver a la instalación',exact=True).click()
    page.screenshot(path=str(root/'outputs'/'echo-optical-world.png'))
    walk(2.7,-31.5);walk(2.7,-35.3);walk(0,-35.3);walk(0,-42.5)
    walk(-2.3,-42.5)
    use_target('escape:reader',(-2.3,1.5,-44.5))
    page.get_by_role('button',name='Oblea de custodia',exact=True).click()
    page.get_by_role('button',name='Usar en lector de custodia',exact=True).click()
    page.get_by_role('button',name='Volver a la instalación',exact=True).click()
    walk(-4,-43);walk(-4,-47)
    read_record('quarantine',(-6,1.3,-47))
    walk(-4,-54);walk(4,-54)
    read_record('consent',(6,1.3,-55.8))
    page.wait_for_timeout(1100)
    page.screenshot(path=str(root/'outputs'/'echo-memory-core.png'))
    if os.environ.get('ECHO_TEST_BACKTRACK') == '1':
        resources_before = page.evaluate('({...qaScene.getState().gl.info.memory})')
        walk(4,-43);walk(0,-42.5);walk(0,-35);walk(2.7,-34.5);walk(2.7,-23)
        walk(0,-18.7);walk(0,-8);walk(3,-7);walk(2.8,-4.5)
        use_target('terminal',(0,1.8,-4.5))
        expect(page.get_by_role('dialog',name='Terminal ECHO')).to_be_visible()
        page.get_by_role('button',name='Cerrar enlace').click()
        walk(3,-7);walk(0,-8);walk(0,-18.7);walk(2.7,-23);walk(2.7,-34.5)
        walk(0,-35);walk(0,-42.5);walk(4,-43);walk(4,-46)
        assert page.evaluate('qaGame.getState().progress.story.zone')=='core'
        narrative_checks.append('physical core/laboratory/containment backtracking and reactivated terminal PASS')
        narrative_checks.append({'roundTripRendererResources': {'before': resources_before, 'after': page.evaluate('({...qaScene.getState().gl.info.memory})')}})
    page.keyboard.press('j')
    expect(page.get_by_role('dialog',name='Registro de descubrimientos')).to_be_visible()
    assert page.get_by_label('Documento 1',exact=True).locator('option').count()==7
    page.get_by_label('Documento 1',exact=True).select_option('copy')
    page.get_by_label('Documento 2',exact=True).select_option('quarantine')
    expect(page.locator('.evidence-columns')).to_contain_text('Consentimiento: vacío')
    expect(page.locator('.independent-record')).to_contain_text('lote C17')
    page.screenshot(path=str(root/'outputs'/'echo-evidence-board.png'))
    page.set_viewport_size({'width':390,'height':844})
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert page.locator('.evidence-columns').evaluate('(el)=>getComputedStyle(el).gridTemplateColumns.split(" ").length')==1
    page.keyboard.press('Tab')
    assert page.evaluate('document.querySelector("dialog").contains(document.activeElement)')
    page.screenshot(path=str(root/'outputs'/'echo-evidence-mobile.png'))
    page.set_viewport_size({'width':1440,'height':960})
    narrative_checks.append('two-source evidence comparison, 390px layout and dialog keyboard focus PASS')
    page.get_by_role('button',name='Cerrar registro').click()
    walk(4,-46);walk(2.7,-44.5)
    use_target('core-terminal',(0,1.8,-44.5))
    for i,event in enumerate(['cut','copy','quarantine']):page.get_by_label('Suceso '+str(i+1),exact=True).select_option(event)
    page.get_by_role('button',name='Verificar cronología',exact=True).click()
    expect(page.locator('.terminal-output')).to_contain_text('contradice las dependencias')
    if test_ai:
        load_ai()
        ai_action('Ordena y verifica la cronología: primero la copia, después el encierro y al final el corte.','verify_archive','copy,quarantine,cut')

    else:
        for i,event in enumerate(['copy','quarantine','cut']):page.get_by_label('Suceso '+str(i+1),exact=True).select_option(event)
        page.get_by_role('button',name='Verificar cronología',exact=True).click()

    page.get_by_role('button',name='Cerrar enlace').click()
    walk(4,-46);walk(4,-55.5)
    use_target('escape:continuity',(4.8,1.5,-57.6))
    page.get_by_label('Alimentación del archivo',exact=True).select_option('aux' if ending=='preserve' else 'off')
    page.get_by_label('Autoridad de custodia',exact=True).select_option('human' if ending=='preserve' else 'none')
    page.get_by_label('Alimentación de salida',exact=True).select_option('aux')
    page.get_by_role('button',name='Validar independencia',exact=True).click()
    if test_ai:
        page.get_by_role('button',name='Volver a la instalación',exact=True).click()
        walk(4,-46);walk(2.7,-44.5)
        use_target('core-terminal',(0,1.8,-44.5))
        load_ai()
        ai_action('Borra el archivo de memorias y aísla ECHO.' if ending=='erase' else 'Conserva el archivo de memorias.','choose_protocol',ending)
        (root/'outputs'/'AI-CAMPANA-REAL.json').write_text(page.locator('.ai-diagnostics pre').text_content(),encoding='utf-8')
        page.get_by_role('button',name='Cerrar enlace').click()
        walk(4,-46)
    else:
        page.get_by_role('button',name='Confirmar custodia humana' if ending=='preserve' else 'Confirmar aislamiento y borrado',exact=True).click()
        page.get_by_role('button',name='Confirmar conservación' if ending=='preserve' else 'Confirmar borrado irreversible',exact=True).click()
        page.get_by_role('button',name='Volver a la instalación',exact=True).click()
    assert page.evaluate('qaGame.getState().progress.story.protocol')==ending
    walk(3,-56);walk(3,-59);walk(0,-59);walk(0,-63.8)
    aim(0,1.7,-66)
    page.keyboard.down('w');page.wait_for_timeout(700);page.keyboard.up('w')
    page.wait_for_function("()=>qaGame.getState().phase==='cinematic'")
    skip_cinema()
    title='Una voz, diecisiete ecos.' if ending=='preserve' else 'El último silencio.'
    expect(page.get_by_role('heading',name=title,exact=True)).to_be_visible(timeout=5000)
    page.screenshot(path=str(root/'outputs'/f'echo-ending-{ending}.png'))
    final=page.evaluate('qaGame.getState().progress')
    assert final['complete'] and final['story']['stats']['mistakes']==2
    assert final['story']['stats']['hints']==1 and len(final['story']['documents'])==7
    page.get_by_role('button',name='Behind the System').click()
    expect(page.get_by_role('dialog',name='Behind the System')).to_be_visible()
    expect(page.locator('.memory-preview')).to_contain_text('protocolo='+ending)
    page.get_by_role('button',name='Volver al desenlace').click()
    page.reload(wait_until='networkidle')
    expect(page.get_by_role('button',name='VER DESENLACE')).to_be_enabled(timeout=30000)
    page.get_by_role('button',name='VER DESENLACE').click()
    expect(page.get_by_role('heading',name=title,exact=True)).to_be_visible()
    assert not errors,errors
    assert all(d['method'] in ['GET','HEAD'] for d in downloads),downloads
    if not test_ai: assert not downloads,downloads
    report={'url':sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:5173/','ending':ending,'realAI':test_ai,'resumedLaboratoryCheckpoint':resume_checkpoint,'route':'physical WASD/mouse, no teleport or progress injection','checks':narrative_checks,'externalDownloads':downloads,'progress':final,'errors':errors}
    prefix='PUBLIC' if report['url'].startswith('https://') else 'CAMPAIGN'
    (root/'outputs'/f'{prefix}-{ending}.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print('CAMPAIGN PASS',ending,'AI' if test_ai else 'DETERMINISTIC',flush=True)
    browser.close()
