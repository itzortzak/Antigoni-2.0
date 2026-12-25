from playwright.sync_api import sync_playwright
from pathlib import Path
import json, os
root=Path(__file__).resolve().parents[1]
html=Path(os.environ.get('PORTABLE_FILE',str(root/'Antigoni_2.0_Alpha.html'))).resolve().as_uri()
screens=root/'docs'/'test-artifacts'; screens.mkdir(parents=True,exist_ok=True); errors=[]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    ctx=browser.new_context(viewport={'width':1365,'height':920},accept_downloads=True)
    page=ctx.new_page()
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.goto(html)
    page.locator('.mode-card').first.wait_for(timeout=15000)
    page.screenshot(path=str(screens/'home-desktop.png'),full_page=True)
    def setup(mode,length):
        page.locator(f'[data-mode="{mode}"]').click()
        page.locator('#length').select_option(str(length))
        page.locator('#pilot').check()
        page.locator('#preview').click()
        page.locator('[data-action="begin"]').wait_for()
        page.locator('[data-action="begin"]').click()
        if page.locator('dialog[open]').count():
            page.locator('[data-action="modal-confirm"]').click()
        page.locator('#question-title').wait_for()
    def choose():
        page.locator('.option:not([disabled])').first.click()
        page.locator('[data-action="lock"]').click()
    setup('practice',5)
    page.screenshot(path=str(screens/'quiz-desktop.png'),full_page=True)
    for i in range(5):
        choose()
        page.locator('.feedback').wait_for()
        if i==0:page.screenshot(path=str(screens/'feedback-desktop.png'),full_page=True)
        page.locator('[data-action="next"]').click()
    page.locator('.summary-hero').wait_for()
    assert page.locator('.stat-grid').count()==1
    with page.expect_download() as download:
        page.locator('[data-action="export"]').click()
    assert download.value.suggested_filename.endswith('.csv')
    page.locator('main [data-action="home"]').click()
    setup('challenge',6)
    page.locator('[data-action="chorus"]').click()
    page.locator('[data-action="modal-confirm"]').click()
    assert page.locator('.option.removed').count()==2
    assert page.locator('[data-action="swap"]').is_disabled()
    choose();page.locator('[data-action="next"]').click()
    old=page.locator('#question-title').inner_text()
    page.locator('[data-action="swap"]').click()
    page.locator('[data-action="modal-confirm"]').click()
    new=page.locator('#question-title').inner_text()
    assert old!=new
    page.reload();page.locator('[data-action="resume"]').wait_for();page.locator('[data-action="resume"]').click()
    assert page.locator('#question-title').inner_text()==new
    page.locator('[data-action="exit"]').click();page.locator('[data-action="modal-confirm"]').click()
    setup('classroom',4)
    for i in range(8):
        choose()
        assert 'κλειδώθηκε' in page.locator('.feedback').inner_text()
        assert page.locator('[data-action="next"]').count()==0
        page.locator('[data-action="reveal"]').click()
        assert 'Σωστό:' in page.locator('.feedback').inner_text()
        page.locator('[data-action="next"]').click()
    assert page.locator('.summary-hero').count()==1
    assert page.locator('table').first.locator('tbody tr').count()==2
    page.screenshot(path=str(screens/'results-desktop.png'),full_page=True)
    page.locator('main [data-action="home"]').click()
    # Restrict to the two-question TS4 unit
    page.locator('[data-mode="challenge"]').click()
    page.locator('details.filter').nth(1).locator('summary').click()
    page.locator('input[data-field="unit_id"][value="TS4"]').check()
    page.locator('#pilot').check();page.locator('#preview').click()
    assert 'Μελέτη' in page.locator('#offer').inner_text()
    assert '2' in page.locator('#offer').inner_text()
    page.screenshot(path=str(screens/'filtered-desktop.png'),full_page=True)
    # Own mobile context
    mobile=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=1)
    mp=mobile.new_page();mp.on('pageerror',lambda e: errors.append(str(e)));mp.goto(html);mp.locator('.mode-card').first.wait_for()
    mp.screenshot(path=str(screens/'home-mobile.png'),full_page=True)
    mp.locator('[data-mode="practice"]').click()
    mp.locator('#pilot').check();mp.locator('#preview').click();mp.locator('[data-action="begin"]').click();mp.locator('#question-title').wait_for()
    mp.screenshot(path=str(screens/'quiz-mobile.png'),full_page=True)
    for pg in [page,mp]:
        assert pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth+1'), 'horizontal overflow'
    # Timer and pause through a controlled browser clock (classroom).
    tp=browser.new_page(viewport={'width':1024,'height':768})
    tp.on('pageerror',lambda e: errors.append(str(e)))
    tp.clock.install()
    tp.goto(html);tp.locator('[data-mode="classroom"]').wait_for()
    tp.locator('[data-mode="classroom"]').click()
    tp.locator('#length').select_option('4');tp.locator('#timer').select_option('30')
    tp.locator('#pilot').check();tp.locator('#preview').click();tp.locator('[data-action="begin"]').click()
    tp.locator('#clock').wait_for()
    tp.locator('[data-action="pause"]').click()
    tp.clock.fast_forward(35000)
    assert 'παύση' in tp.locator('.notice').inner_text()
    tp.locator('[data-action="pause"]').click();tp.clock.fast_forward(31000)
    assert 'κλειδώθηκε' in tp.locator('.feedback').inner_text()
    tp.locator('[data-action="reveal"]').click()
    assert 'Λήξη χρόνου' in tp.locator('.feedback').inner_text()
    tp.locator('[data-action="next"]').click()
    assert 'Ομάδα Β' in tp.locator('.quiz-head').inner_text()
    print('Browser timer/pause: PASS')
    assert not errors, errors
    print('Browser smoke: PASS — 3 modes, challenge help + swap, reload, CSV export, filtered scope, desktop and mobile, no JS exceptions.')
    browser.close()
