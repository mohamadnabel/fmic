import assert from 'node:assert/strict';
import { test } from 'node:test';
import { importCoordinates } from '../src/lib/location-picker.ts';

const pin = { latitude:24.7136, longitude:46.6753 };
const failNetwork = async () => { assert.fail('This input must not trigger a network request'); };

test('coordinate pairs and selected Google pins take precedence over camera center', async () => {
  for (const input of [
    '24.7136, 46.6753',
    '24.7136، 46.6753',
    'https://maps.google.com/?q=24.7136%2C46.6753',
    'https://www.google.com/maps/search/?api=1&query=24.7136%2C46.6753',
    'https://www.google.com/maps/place/24.7136,+46.6753/',
    'https://www.google.com.sa/maps/place/Warehouse/@22.95,44.4,17z/data=!4m6!3m5!1sabc!8m2!3d24.7136!4d46.6753!16sabc',
  ]) assert.deepEqual(await importCoordinates(input, failNetwork), pin, input);

  for (const input of [
    'https://www.google.com/maps/@24.7136,46.6753,17z',
    'https://www.google.com/maps/place/Warehouse/@24.7136,46.6753,17z',
    'https://www.google.com/maps/dir/A/B/data=!3d24.7!4d46.6!3d24.8!4d46.7',
    '95.0, 46.0',
    'https://maps.app.goo.gl.evil.example/pin',
    'https://maps.app.goo.gl@127.0.0.1/pin',
    'https://maps.app.goo.gl:8443/pin',
  ]) await assert.rejects(importCoordinates(input, failNetwork), undefined, input);
});

test('short link checks each redirect and never fetches the long link or an untrusted host', async () => {
  const calls = [];
  const redirect = async (url, options) => {
    calls.push(url.href);
    assert.equal(options.redirect, 'manual');
    assert.ok(options.signal);
    return new Response(null, { status:302, headers:{ location: calls.length === 1 ?
      '/secondLink' : 'https://www.google.com/maps/place/Warehouse/@22,45,13z/data=!3d24.7136!4d46.6753' } });
  };
  assert.deepEqual(await importCoordinates('https://maps.app.goo.gl/firstLink?ignored=1', redirect), pin);
  assert.deepEqual(calls, ['https://maps.app.goo.gl/firstLink','https://maps.app.goo.gl/secondLink']);

  for (const blocked of [
    'https://169.254.169.254/latest', 'https://www.google.com@evil.example/maps/place/24,46',
    'http://maps.app.goo.gl/secondLink', 'https://www.google.com/url?q=https%3A%2F%2Fevil.example',
  ]) {
    let sent = 0;
    await assert.rejects(importCoordinates('https://maps.app.goo.gl/firstLink', async () => {
      sent++;
      return new Response(null, {status:302,headers:{location:blocked}});
    }));
    assert.equal(sent, 1);
  }
});

test('short link rejects redirects loops and unsuccessful responses', async () => {
  let count = 0;
  await assert.rejects(importCoordinates('https://maps.app.goo.gl/firstLink', async () => {
    count++;
    return new Response(null, { status:302, headers:{location:'/firstLink'} });
  }));
  assert.equal(count,4);
  await assert.rejects(importCoordinates('https://maps.app.goo.gl/firstLink', async () => new Response('not found',{status:404})));
});
