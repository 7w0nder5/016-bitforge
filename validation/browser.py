"""Offline interaction checks. Requires Microsoft Edge and Playwright Python."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import sys, json

edge=Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')
assert edge.is_file()
source=Path(sys.argv[1] if len(sys.argv)>1 else 'docs/index.html').resolve()
out=Path(sys.argv[2] if len(sys.argv)>2 else 'out')
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=str(edge),headless=True)
    pg=browser.new_page(offline=True,viewport={'width':1440,'height':1000},accept_downloads=True)
    pg.set_default_timeout(4000)
    failures=[]
    pg.on('pageerror',lambda e: failures.append(str(e)[:200]))
    pg.on('console',lambda m: failures.append(m.text[:200]) if m.type=='error' else None)
    pg.goto(source.as_uri())
    def button(key): return pg.locator('[data-action="'+key+'"]').first
    def click(key): button(key).click()
    def field(key): return pg.locator('[data-field="'+key+'"]').first
    def choose(key,entry): field(key).select_option(str(entry))
    def shot(name):
        pg.evaluate('window.scrollTo(0,0)')
        pg.screenshot(path=out/(name+'.png'),full_page=True)
    def clean():
        assert not failures, failures
        assert not pg.is_visible('#alert'),pg.inner_text('#alert')
        assert pg.evaluate('document.documentElement.scrollWidth<=innerWidth'), pg.viewport_size
    def load(key,file):
        with pg.expect_file_chooser() as wait:
            click(key)
        wait.value.set_files(str(file))
        pg.wait_for_timeout(180)
    def download(key):
        with pg.expect_download() as wait:
            click(key)
        obj=wait.value
        file=out/obj.suggested_filename
        obj.save_as(file)
        assert file.stat().st_size>40
        return file
    clean()
    assert '6/ 1,024' in pg.inner_text('#metrics')
    shot('array')
    pg.locator('canvas').focus()
    pg.keyboard.press('ArrowRight')
    assert '(1, 0)' in pg.inner_text('#probe')
    assert pg.evaluate('document.activeElement.tagName')=='CANVAS'
    pg.keyboard.press('ArrowDown')
    assert '(1, 1)' in pg.inner_text('#probe')
    click('nextBit')
    click('errors')
    pg.locator('canvas').click(position={'x':20,'y':20})
    assert 'Cᵤ' in pg.inner_text('#probe')
    click('banks')
    download('trace')
    project=download('save')
    click('layout-mirror')
    assert '0/ 1,024' in pg.inner_text('#metrics')
    load('open',project)
    for tab in ['static','density','fit','fft','trim','study']:
        click('tab-'+tab)
        clean()
        shot(tab)
    click('tab-static')
    click('zoom')
    click('worst')
    download('staticCsv')
    click('tab-density')
    counts=download('countsCsv')
    load('countsImport',counts)
    assert '已导入计数' in pg.inner_text('#view')
    click('simulation')
    choose('kind','sine')
    clean()
    choose('preset','sparse')
    assert '18' in pg.inner_text('#view')
    choose('preset','gradient')
    click('tab-fit')
    pairs=download('pairsCsv')
    download('lut')
    assert len(download('rom').read_text().splitlines())==1024
    load('pairsImport',pairs)
    assert '外部配对记录' in pg.inner_text('#view')
    click('tab-fft')
    codes=download('codesCsv')
    load('codesImport',codes)
    assert '外部码流' in pg.inner_text('#view')
    download('binsCsv')
    click('simulation')
    choose('preset','leak')
    choose('window','blackmanHarris92')
    click('spur')
    choose('preset','curve')
    click('best')
    assert '0.29' in pg.inner_text('#metrics')
    shot('tuned')
    click('lang')
    assert pg.locator('html').get_attribute('lang')=='en'
    choose('preset','gradient')
    shot('english')
    click('lang')
    bad=out/'bad.json'
    bad.write_text('{"format":"bitforge.v1","oops":1}')
    load('open',bad)
    assert pg.is_visible('#alert')
    click('reset')
    for resolution in [3,8,12,14,10]:
        choose('bits',resolution)
        clean()
    checks=0
    for width in [1366,1024,768,390,320]:
        pg.set_viewport_size({'width':width,'height':900})
        for tab in ['array','static','density','fit','fft','trim','study']:
            click('tab-'+tab)
            if width==390 and tab=='array': shot('mobile')
            clean()
            checks+=1
    report={'engine':'Microsoft Edge','version':browser.version,'offline':True,
        'layoutChecks':checks,'consoleErrors':failures,'tabs':7,'csvRoundTrips':3,
        'projectRoundTrip':True,'invalidProjectRejected':True}
    (out/'browser.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8')
    print(report)
    browser.close()
