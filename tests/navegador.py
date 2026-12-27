"""Pruebas de interfaz en Chromium. Uso: python tests/navegador.py [URL].
Sin argumento se necesita un servidor local en el puerto 8000. No se envían visitas a GA.
"""
import os
import sys
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8000/terraza-sol-sombra.html'
with sync_playwright() as pw:
    opts={}
    if os.getenv('CHROMIUM'):opts['executable_path']=os.getenv('CHROMIUM')
    if os.getenv('HTTPS_PROXY'):opts['proxy']={'server':os.getenv('HTTPS_PROXY'),'bypass':'localhost,127.0.0.1'}
    browser=pw.chromium.launch(**opts)
    try:
        ctx=browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,timezone_id="Europe/Madrid")
        pg=ctx.new_page()
        pg.set_default_timeout(30000)
        ga=[];errors=[]
        pg.on('pageerror',lambda e:errors.append(str(e)))
        def external(route):
            host=urlparse(route.request.url).netloc
            if host=='www.googletagmanager.com':
                ga.append(route.request.url)
                route.fulfill(body='/* test */',content_type='application/javascript')
            elif host==urlparse(url).netloc:route.continue_()
            else:route.abort()
        ctx.route('**/*',external)
        def click(s):pg.locator(s).first.click()
        def ready():
            pg.wait_for_function("document.getElementById('mainText').textContent!=='Calculando…'")
            assert 'Sin datos' not in pg.inner_text('#mainText'),pg.inner_text('#panel')
        def choose(query):
            pg.fill('#q',query);pg.press('#q','Enter')
            click('#suggest .item');ready()
        def save(name):
            click('#save');pg.fill('#favName',name);click('#content .primary')
            pg.wait_for_selector('#sheet',state='hidden')
        pg.goto(url,wait_until='domcontentloaded',timeout=60000)
        click('#reject')
        pg.wait_for_function('!!navigator.serviceWorker.controller',timeout=60000)
        assert not ga
        click('#settings')
        with pg.expect_request('https://www.googletagmanager.com/**'):
            click('#yesGA')
        click('#close')
        pg.wait_for_function('!!window.dataLayer')
        assert len(ga)==1 and ga[0].endswith('G-TFETQKRHR4')
        click('#settings');click('#noGA');click('#close')
        assert pg.evaluate("window['ga-disable-G-TFETQKRHR4']===true")
        print('Consentimiento, retirada y caché de aplicación correctos')
        choose('Gran Bia 28')
        assert 'GRAN VÍA 28' in pg.inner_text('#address').upper()
        pg.fill('#date','2026-12-21');pg.fill('#time','14:15');ready()
        click('#seasons');assert pg.locator('#content .item').count()==4
        click('#close');click('#compare')
        pg.get_by_text('Comparar dos fechas',exact=True).click()
        pg.fill('#pair1','2026-06-21')
        assert pg.locator('#pairResult .card').count()==2
        click('#close');save('Vivienda A')
        choose('Puerta del Sol 7')
        assert pg.input_value('#time')=='14:15' and pg.input_value('#date')=='2026-12-21'
        save('Vivienda B')
        click('#saved')
        checks=pg.locator('#content input[type=checkbox]')
        # El diálogo se abre antes de recibir la lista asíncrona de IndexedDB.
        checks.nth(1).wait_for(state='visible')
        assert checks.count()==2
        checks.nth(0).check();checks.nth(1).check()
        click('#content .primary')
        pg.wait_for_function("document.querySelector('#compareStatus').textContent.startsWith('Sol directo')")
        assert pg.locator('#favCompare th').count()==3
        assert 'Sin datos' not in pg.inner_text('#favCompare')
        click('#close')
        print('Portales, fecha, hora, estaciones y comparación de dos viviendas correctos')
        click('#scanBtn');click('#winter')
        assert pg.locator('#scanDay').evaluate('(el)=>getComputedStyle(el).opacity')=='1'
        pg.fill('#minHours','1');click('#content .primary')
        pg.wait_for_selector('#content .item')
        assert 'evaluables' in pg.inner_text('#content')
        click('#content .item');ready()
        click('#toBar');ready()
        assert pg.input_value('#time')=='14:15' and pg.input_value('#date')=='2026-12-21'
        click('#saved');pg.wait_for_selector('#content p')
        assert 'Vivienda A' not in pg.inner_text('#content');click('#close')
        click('#near');pg.wait_for_selector('#nearRows .item');click('#nearRows .item');ready()
        save('Terraza C')
        click('#scanBtn')
        pg.fill('#from','14:00');pg.fill('#stay','30');pg.select_option('#radius','250')
        pg.select_option('#want','shade');click('#content .primary')
        pg.wait_for_function("document.querySelector('#sheet[open]')?.innerText.includes('evaluables')")
        click('#close')
        click('#theme')
        pg.reload(wait_until='domcontentloaded')
        pg.wait_for_function("document.documentElement.dataset.use==='bar'")
        assert pg.inner_text('#themeName')=='Solar'
        click('#saved');pg.wait_for_selector('#content .card')
        assert 'Terraza C' in pg.inner_text('#content') and 'Vivienda B' not in pg.inner_text('#content')
        click('#close')
        print('Búsqueda en ambas modalidades, filtros, tema y favoritos separados correctos')
        click('#municipality');pg.get_by_text('Santiago de Compostela',exact=True).click()
        click('#near');pg.wait_for_selector('#nearRows .item')
        assert 'OpenStreetMap' in pg.inner_text('#nearRows')
        click('#nearRows .item');ready()
        assert 'Cobertura' not in pg.inner_text('#mainText')
        click('#now');assert 'DIRECTO' in pg.inner_text('#live').upper()
        ctx.set_offline(True)
        pg.reload(wait_until='domcontentloaded');click('#toHome');click('#seasons')
        assert pg.locator('#content .item').count()==4 and len(ga)==1 and not errors,errors
        print('Santiago, hora actual y reapertura sin red correctos')
    finally:
        browser.close()
