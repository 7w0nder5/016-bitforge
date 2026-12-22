"""Compare the public Pages bundle with the release build in isolated Edge."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from hashlib import sha256

root=Path(__file__).resolve().parents[1]
edge=Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')
assert edge.is_file()
expected=sha256((root/'docs/index.html').read_bytes()).hexdigest()
site='https://7w0nder5.github.io/016-bitforge/'
checks={
    'gradient':('tab-array','6/ 1,024'),
    'recover':('tab-probe','0.71875'),
    'ambiguous':('tab-probe','0.765625'),
    'rc':('tab-rc','6.87417'),
    'budget':('chapter-budget','24,576'),
    'retest':('chapter-retest','46,020'),
    'layout':('tab-layout','65,536'),
    'bias':('chapter-bias','0.783742'),
    'fixed':('tab-fixed','264'),
    'carry':('tab-carry','8.55158'),
}
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=str(edge),headless=True)
    page=browser.new_page(viewport={'width':1366,'height':900})
    errors=[]
    page.on('pageerror',lambda err:errors.append(str(err)[:300]))
    page.route('**/*',lambda route:route.continue_() if route.request.url.startswith(site) else route.abort())
    response=page.goto(site+'?v='+expected[:16],timeout=45000,wait_until='domcontentloaded')
    assert response and response.status==200
    body=response.body()
    actual=sha256(body).hexdigest()
    print('HTTP',response.status,len(body),actual,flush=True)
    assert actual==expected
    for name,(action,marker) in checks.items():
        if name=='rc':
            page.evaluate("location.hash='gradient'")
            page.locator('[data-action="tab-array"].active').wait_for(timeout=8000)
        page.evaluate('key=>location.hash=key',name)
        page.locator('[data-action="'+action+'"].active').wait_for(timeout=8000)
        page.wait_for_function("s=>document.querySelector('main').innerText.includes(s)",arg=marker,timeout=8000)
        assert not page.is_visible('#alert')
        assert not errors,errors
        print(name,'OK',flush=True)
    browser.close()
