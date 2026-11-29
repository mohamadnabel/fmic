import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { test } from 'node:test';

const base = new URL(process.env.TEST_ORIGIN ?? 'http://localhost:3156');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname), 'Use a local attendance instance.');
const latitude = 24.7136;
const longitude = 46.6753;
const site = {
  id: 'test-warehouse', name: 'Riyadh Warehouse', type: 'WAREHOUSE', project: '', address: 'Riyadh',
  latitude, longitude, radius: 150, supervisorId: null, active: true, notes: '', days: 127,
  startMinute: 480, endMinute: 1020, breakMinutes: 60, graceMinutes: 10, employeeIds: ['worker'],
};
const employee = {id:'worker', fullName:'Browser Test', employeeCode:'FMIC01', department:'Construction', isActive:true};
const text = {en: ['Attendance','Open navigation'], ar:['الحضور والانصراف','فتح القائمة']};

async function open(browser, role, { mobile = true, language = 'en', allow = true } = {}) {
  const context = await browser.newContext({
    viewport: {width:mobile ? 390 : 1440,height:900},
    geolocation: {latitude,longitude,accuracy:5},
    ...(allow ? { permissions:['geolocation'] } : {}),
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  if (language === 'ar') await page.addInitScript(() => localStorage.setItem('fmic-language','ar'));
  if (!allow) await page.addInitScript(() => {
    Object.defineProperty(navigator.geolocation,'getCurrentPosition',{
      value: (_success, fail) => fail({code:1,message:'Location permission denied'}),
    });
  });
  let visit = null;
  const punches = [];
  const pickerRequests = [];
  await page.route('**/api/**', async route => {
    const request = route.request(), {pathname} = new URL(request.url());
    if (pathname.endsWith('/location-picker') && request.method() === 'POST') {
      const body = request.postDataJSON();
      pickerRequests.push(body);
      return route.fulfill({ json: body.action === 'import' ? {latitude:24.71,longitude:46.67} :
        {results:[{latitude:24.72,longitude:46.68,label:'Riyadh Project Site'}]} });
    }
    if (pathname.endsWith('/clock') && request.method() === 'POST') {
      const body = request.postDataJSON();
      punches.push(body);
      const now = new Date().toISOString();
      visit = body.action === 'IN' ? {id:'visit',employeeId:employee.id,locationId:site.id,workDay:now.slice(0,10),checkIn:now,checkOut:null,
        scheduledStart:now,scheduledEnd:new Date(Date.now()+3600000).toISOString(),breakMinutes:60,graceMinutes:10} : {...visit,checkOut:now};
      return route.fulfill({status:201,json:{id:'visit',distance:0,timestamp:now}});
    }
    const fixtures = {
      '/api/auth/session': {user:{...employee,role,assignmentIds:[],mustChangePassword:false}},
      '/api/employees': {employees:[employee]},
      '/api/custody': {transactions:[]},
      '/api/overtime': {logs:[]},
      '/api/leaves': {leaves:[]},
      '/api/accounts': {accounts:[]},
      '/api/attendance/clock': {sites:[{...site,id:'far-site',name:'Distant project',type:'PROJECT_SITE',latitude:25},site],latest:visit,visits:visit?[visit]:[],serverTime:new Date().toISOString(),lastVerification:visit?{kind:'IN',distance:0,locationId:visit.locationId}:null},
      '/api/attendance/locations': {sites:[site],defaultRadius:150},
      '/api/attendance/corrections': {corrections:[],hasMore:false,locations:[site]},
      '/api/attendance': {rows:[],total:0,summary:{checkedIn:0,working:0,late:0,minutes:0},trends:[],byLocation:[],events:[],audit:[]},
    };
    return route.fulfill({json:fixtures[pathname] ?? {}});
  });
  assert.equal((await page.goto(base.href)).status(),200);
  if (mobile) await page.getByRole('button',{name:text[language][1]}).click();
  await page.getByRole('button',{name:text[language][0],exact:true}).click();
  return {context,page,punches,pickerRequests};
}

test('simulated mobile GPS, permission denial and desktop location management', async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BIN ?? '/usr/bin/chromium', args:['--no-sandbox'],
  });
  try {
    const mobile = await open(browser,'TECHNICIAN');
    await mobile.page.getByRole('button',{name:'Find nearby locations',exact:true}).click();
    await mobile.page.getByText(/Closest work location.*Riyadh Warehouse/).waitFor();
    await mobile.page.getByText(/outside the selected location/).waitFor();
    assert.equal(mobile.punches.length,0);
    await mobile.page.getByRole('button',{name:'Select closest location'}).click();
    await mobile.page.getByText(/inside the selected location/).waitFor();
    await mobile.page.getByRole('button',{name:'Check In',exact:true}).click();
    await mobile.page.getByText('Check-in recorded.',{exact:true}).waitFor();
    assert.equal(mobile.punches[0].latitude,latitude);
    assert.equal(mobile.punches[0].accuracy,5);
    await mobile.page.getByRole('button',{name:'Check Out',exact:true}).click();
    await mobile.page.getByText('Check-out recorded.',{exact:true}).waitFor();
    assert.deepEqual(mobile.punches.map(p=>p.action),['IN','OUT']);
    assert.equal(await mobile.page.evaluate(()=>document.documentElement.scrollWidth),390);
    await mobile.context.close();

    const denied = await open(browser,'TECHNICIAN',{allow:false});
    await denied.page.getByRole('button',{name:'Check In',exact:true}).click();
    await denied.page.getByRole('alert').getByText(/Location permission was denied/).waitFor();
    await denied.page.getByRole('button',{name:'Request attendance correction'}).click();
    await denied.page.getByRole('heading',{name:'Request attendance correction'}).waitFor();
    assert.equal(denied.punches.length,0);
    await denied.context.close();

    const admin = await open(browser,'CEO',{mobile:false});
    await admin.page.getByRole('button',{name:'Work locations',exact:true}).click();
    await admin.page.getByRole('button',{name:'Edit',exact:true}).click();
    const map = admin.page.locator('.leaflet-container').first();
    await map.waitFor();
    await map.locator('svg path').first().waitFor();
    const tile = map.locator('img.leaflet-tile').first();
    await tile.waitFor({state:'attached'});
    assert.equal(await tile.getAttribute('referrerpolicy'),'strict-origin');
    const radius = admin.page.getByLabel('Geofence radius (m)',{exact:true});
    assert.equal(await radius.inputValue(),'150');
    await admin.page.getByRole('button',{name:/^300\s*m$/}).click();
    assert.equal(await radius.inputValue(),'300');
    await admin.page.getByRole('slider',{name:'Geofence radius slider'}).press('ArrowRight');
    assert.equal(await radius.inputValue(),'301');
    await admin.page.getByText('Advanced Settings',{exact:true}).click();
    const latitudeField = admin.page.getByLabel('Latitude',{exact:true});
    const longitudeField = admin.page.getByLabel('Longitude',{exact:true});
    assert.equal(await latitudeField.inputValue(),String(latitude));

    await admin.page.getByRole('button',{name:'Use my current location',exact:true}).click();
    await admin.page.getByText(/GPS accuracy: 5 m/).waitFor();
    assert.equal(await latitudeField.inputValue(),'24.7136000');

    await admin.page.getByLabel('Google Maps link or coordinates',{exact:true}).fill('https://maps.app.goo.gl/TestShare');
    await admin.page.getByRole('button',{name:'Import location',exact:true}).click();
    await admin.page.getByText('Location imported.',{exact:true}).waitFor();
    assert.equal(await longitudeField.inputValue(),'46.6700000');

    await admin.page.getByLabel('Search for a location',{exact:true}).fill('مستودع الرياض');
    assert.equal(admin.pickerRequests.length,1);
    await admin.page.getByLabel('Search for a location',{exact:true}).press('Enter');
    await admin.page.getByRole('button',{name:'Riyadh Project Site',exact:true}).click();
    assert.equal(await latitudeField.inputValue(),'24.7200000');
    assert.equal(admin.pickerRequests[1].value,'مستودع الرياض');

    const pin = map.locator('.fmic-location-marker').first();
    await pin.click({trial:true});
    await admin.page.waitForFunction(() => !document.querySelector(".leaflet-zoom-anim"));
    await pin.scrollIntoViewIfNeeded();
    const box = await pin.boundingBox();
    assert.ok(box);
    await admin.page.mouse.move(box.x+box.width/2,box.y+box.height/2);
    await admin.page.mouse.down();
    await admin.page.mouse.move(box.x+box.width/2+45,box.y+box.height/2+25,{steps:8});
    await admin.page.mouse.up();
    await admin.page.getByText('Map location selected.',{exact:true}).waitFor();
    assert.notEqual(await latitudeField.inputValue(),'24.7200000');

    await admin.page.getByRole('button',{name:'Fullscreen map',exact:true}).click();
    const fullscreen=admin.page.getByRole('dialog',{name:'Fullscreen map'});
    await fullscreen.waitFor();
    await fullscreen.getByRole('button',{name:'Close map'}).click();
    await fullscreen.waitFor({state:'hidden'});
    await admin.context.close();

    const mobileAdmin = await open(browser,'ADMIN',{allow:false});
    await mobileAdmin.page.getByRole('button',{name:'Work locations',exact:true}).click();
    await mobileAdmin.page.getByRole('button',{name:'New work location',exact:true}).click();
    await mobileAdmin.page.getByRole('button',{name:'Use my current location',exact:true}).click();
    await mobileAdmin.page.getByRole('alert').getByText(/Location permission was denied/).waitFor();
    assert.equal(await mobileAdmin.page.evaluate(()=>document.documentElement.scrollWidth),390);
    await mobileAdmin.context.close();

    const arabic = await open(browser,'TECHNICIAN',{language:'ar'});
    await arabic.page.getByRole('button',{name:'تسجيل الحضور',exact:true}).waitFor();
    assert.equal(await arabic.page.locator('html').getAttribute('dir'),'rtl');
    assert.equal(await arabic.page.evaluate(()=>document.documentElement.scrollWidth),390);
    await arabic.context.close();
  } finally {
    await browser.close();
  }
});
