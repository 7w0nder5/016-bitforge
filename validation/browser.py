"""Offline interaction checks. Requires Microsoft Edge and Playwright Python."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from datetime import datetime,timezone
from hashlib import sha256
from importlib.metadata import version
from platform import python_version
from time import perf_counter
import sys, json

edge=Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')
assert edge.is_file()
source=Path(sys.argv[1] if len(sys.argv)>1 else 'docs/index.html').resolve()
def now():
    return datetime.now(timezone.utc).isoformat(timespec='milliseconds')
def hashes():
    return {'pageSha256':sha256(source.read_bytes()).hexdigest(),
            'scriptSha256':sha256(Path(__file__).read_bytes().replace(b'\r\n',b'\n')).hexdigest()}
inputs=hashes()
started=now()
start=perf_counter()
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
    # Exercise the finder without loading a different dataset.
    browser_page = pg
    browser_page.locator('#lab-find').click()
    search = browser_page.locator('#lab-finder input')
    rows = browser_page.locator('#lab-finder .lf-row')
    assert rows.count() >= 2 and 'undefined' not in browser_page.locator('#lab-finder').inner_text()
    search.press('ArrowUp')
    assert rows.last.evaluate("e => e.classList.contains('lf-current')")
    assert rows.last.get_attribute('target') == '_blank'
    search.fill('zzzz-no-matches')
    search.press('Enter')
    assert rows.count() == 0 and search.is_visible()
    search.fill('Histogram')
    assert rows.count() > 0
    search.press('Escape')
    assert not search.is_visible()
    # Invalid links must not replace the active experiment or survive a reload.
    current = browser_page.evaluate("location.hash")
    assert current
    for fragment in ['invalid-view', current + '/invalid-view/extra']:
        browser_page.evaluate("value => { location.hash = value }", fragment)
        browser_page.wait_for_function("previous => location.hash === previous", arg=current)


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
    for tab in ['rc','static','density','fit','fft','trim','probe','carry','sweep','fixed','layout','study']:
        click('tab-'+tab)
        clean()
        shot(tab)
    for key in ['budget','retest','bias']:
        click('chapter-'+key)
        clean()
        shot(key)
    assert '0.783742' in pg.inner_text('#view')
    bias=download('biasCsv')
    job=download('biasProject')
    load('open',job)
    click('tab-probe')
    load('probeImport',bias)
    assert json.loads(download('probeJson').read_text())['result']['decision']=='pass'
    field('epsilon').fill('0.125')
    field('epsilon').press('Enter')
    load('probeImport',bias)
    assert json.loads(download('probeJson').read_text())['result']['decision']=='unresolved'
    choose('preset','gradient')
    click('tab-rc')
    click('bit-3')
    assert 'B6 · 2000 ps' in pg.inner_text('#view')
    assert '6.87417' in pg.inner_text('#view')
    assert len(download('rcSteps').read_text().splitlines())==322
    assert len(download('rcLimits').read_text().splitlines())==1026
    field('stepPs').fill('1000')
    field('stepPs').press('Enter')
    assert json.loads(download('rcSetup').read_text())['settings']['stepPs']==1000
    click('rcReset')
    assert field('stepPs').input_value()=='500'
    choose('rcTime',1000)
    choose('rcBottom',15)
    experiment=json.loads(download('rcBatchJson').read_text())
    selected=next(i for i,s in enumerate(experiment['settings']) if s['stepPs']==1000 and s['bottomPct']==15 and s['scaling']==1)
    click('inspectRc-'+str(selected))
    assert json.loads(download('rcSetup').read_text())['settings']==experiment['settings'][selected]
    assert int(field('seed').input_value())==experiment['first']
    choose('rcTime',500)
    choose('rcBottom',5)
    choose('preset','gradient')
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
    choose('preset','ideal')
    click('tab-phases')
    clean()
    assert pg.evaluate('location.hash')=='#ideal/phases'
    study=json.loads(download('phaseJson').read_text())['result']
    assert [row['empty'] for row in study['cases']]==[593,0]
    captures=json.loads(download('triggerJson').read_text())['result']
    assert captures['firstGuarded']==4 and captures['guard']['toleranceDeg']>.011
    assert [row['empty'] for row in captures['cases']]==[593,0,0]
    clocks=json.loads(download('clockJson').read_text())['result']
    free=clocks['continuous']
    assert [free['lowMissed'],len(free['trial']['missed']),free['highMissed']]==[0,122,0]
    assert clocks['rephased']['guaranteed'] and not free['guaranteed']
    for key,value in [('clockPpm','1'),('clockNs','0.25')]:
        field(key).fill(value)
        field(key).press('Enter')
    assert json.loads(download('clockJson').read_text())['result']['rephased']['firstGuarded']==5
    click('useClockCount')
    assert field('triggerCount').input_value()=='5'
    click('phaseReset')
    assert json.loads(download('clockJson').read_text())['result']==clocks
    field('triggerCount').fill('3')
    field('triggerCount').press('Enter')
    assert json.loads(download('triggerJson').read_text())['result']['cases'][2]['empty']==19
    click('useTriggerCount')
    assert json.loads(download('triggerJson').read_text())['result']==captures
    field('phaseStart').fill('0.1')
    field('phaseStart').press('Enter')
    assert json.loads(download('phaseJson').read_text())['result']['cases'][0]['empty']==244
    click('phaseReset')
    assert field('phaseStart').input_value()=='0'
    click('lang')
    assert 'Mean reachable bins missed' in pg.inner_text('#view')
    click('lang')
    # Both slopes hit exactly 768 LSB on the 12-point grid.
    click('tab-density')
    choose('kind','sine')
    for key,value in [('spanPct','300'),('centerPct','0')]:
        field(key).fill(value)
        field(key).press('Enter')
    click('tab-phases')
    for key,value in [('phaseC','1'),('phaseN','12')]:
        field(key).fill(value)
        field(key).press('Enter')
    clean()
    ties=json.loads(download('phaseJson').read_text())['result']['cases'][0]['counts']
    assert sum(ties)==12 and ties[767:769]==[0,2]
    choose('preset','gradient')
    click('tab-phases')
    assert json.loads(download('phaseJson').read_text())['result']['cases'][1]['empty']==6
    assert json.loads(download('triggerJson').read_text())['result']['cases'][2]['empty']==7
    click('useTriggerCount')
    stepped=json.loads(download('triggerJson').read_text())['result']
    assert stepped['records']==5 and stepped['cases'][2]['empty']==6
    assert stepped['cases'][2]['missedReachable']==0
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
    click('tab-probe')
    shot('verify')
    capture=download('probeCsv')
    report=json.loads(download('probeJson').read_text())['result']
    assert report['decision']=='pass'
    load('probeImport',capture)
    check=json.loads(download('probeJson').read_text())['result']
    assert check['decision']==report['decision'] and check['verification']['upper']==report['verification']['upper']
    download('boundsCsv')
    click('simulation')
    click('takeProbe')
    clean()
    choose('preset','recover')
    click('dnlBounds')
    before=download('boundsCsv').read_bytes()
    click('afterBounds')
    assert '0.59375 ≤ S ≤ 0.71875 LSB' in pg.inner_text('#view')
    after=download('boundsCsv').read_bytes()
    assert before!=after
    shot('recover')
    assert json.loads(download('refinedJson').read_text())['probes']==2
    original=download('probeCsv')
    load('probeImport',original)
    assert len(download('envelopeCsv').read_text().splitlines())==1026
    plan=download('requestCsv').read_text().splitlines()
    assert [r.split(',')[0] for r in plan[1:]]==['703.40625','703.71875']
    answers=out/'answers.csv'
    answers.write_text('code,inputLsb\n703,703.71875\n703,703.40625\n')
    load('answerImport',answers)
    merged=json.loads(download('probeJson').read_text())['result']
    assert merged['decision']=='pass' and merged['acquisitionVerified'] is False
    assert len(download('mergedCsv').read_text().splitlines())==14325
    assert not button('requestCsv').count()
    click('simulation')
    load('probeImport',download('refinedCsv'))
    assert json.loads(download('probeJson').read_text())['result']['decision']=='pass'
    assert download('boundsCsv').read_bytes()==after
    choose('preset','ambiguous')
    assert json.loads(download('refinedJson').read_text())['decision']=='unresolved'
    click('tab-layout')
    choose('layoutIndex',7)
    choose('layoutCase',3)
    click('nextSite')
    assert len(download('mask-7').read_text().splitlines())==1025
    click('tab-carry')
    assert '8.55158' in pg.inner_text('#view')
    choose('carrySource','model')
    download('carryJson')
    choose('carrySource','pico')
    click('tab-fixed')
    click('tick-3')
    assert '同步复位' in pg.inner_text('#view')
    click('tick-15')
    assert len(download('clockCsv').read_text().splitlines())==66
    choose('precision',8)
    assert '.COEFF_FRAC(8)' in download('parameters').read_text()
    assert len(download('weights').read_text().splitlines())==11
    click('tab-sweep')
    for direction in ['requestedFrequency','comparatorNoiseRms','jitterRms']:
        choose('direction',direction)
        assert json.loads(download('sweepJson').read_text())['result']['variable']==direction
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
    checks=layout_checks=study_checks=0
    widths=[1366,1024,768,390,320]
    tabs=['array','rc','static','density','phases','fit','fft','trim','probe','carry','sweep','fixed','layout','study']
    for width in widths:
        pg.set_viewport_size({'width':width,'height':900})
        for tab in tabs:
            click('tab-'+tab)
            if width==390 and tab=='array': shot('mobile')
            clean()
            checks+=1
            layout_checks+=int(tab=='layout')
        for key in ['study','budget','retest','bias']:
            click('chapter-'+key)
            clean()
            study_checks+=1
    assert inputs==hashes()
    report={**inputs,'startUtc':started,'utc':now(),'seconds':perf_counter()-start,
        'engine':'Microsoft Edge','version':browser.version,'offline':True,
        'python':python_version(),'playwright':version('playwright'),'widths':widths,
        'responsiveViewChecks':checks,'layoutViewChecks':layout_checks,'studyChapterChecks':study_checks,
        'consoleErrors':failures,'tabs':len(tabs),'rcExports':True,
        'csvRoundTrips':8,'benchRetest':True,'biasReplay':True,'phaseGridReplay':True,
        'triggerReplay':True,'clockReplay':True,'projectRoundTrip':True,'invalidProjectRejected':True}
    (out/'browser.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8')
    print(report)
    browser.close()
