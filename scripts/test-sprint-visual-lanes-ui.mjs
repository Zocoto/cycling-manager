// Real sprint renderer in isolated Chromium; no session, DB, or network access.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import postcss from "postcss";
import tailwindcss from "@tailwindcss/postcss";

const [modulePath, executablePath, artifactDirectory] = process.argv.slice(2);
assert(modulePath && executablePath, "Supply existing playwright-core and Chromium paths");
const { chromium } = await import(pathToFileURL(modulePath).href);
const globalStyles = readFileSync("app/globals.css", "utf8")
  .replace('@import "tailwindcss";', '@import "tailwindcss" source(none);');
const css = await postcss([tailwindcss()]).process(`
  ${globalStyles}
  @source "../components/game/race-live-lab.tsx";
  @source "../components/game/race-cyclist-detailed.tsx";
  @source "../components/game/race-media-convoy.tsx";
  @source "../components/game/race-scenery.tsx";
  * { box-sizing:border-box; }
  body { margin:0; background:#142c25; color:white; font-family:Arial,sans-serif; }
  main { padding:16px; }
`, { from: join(process.cwd(), "app/sprint-lanes-harness.css") });

const bundle = await build({
  stdin: {
    resolveDir: process.cwd(), loader: "tsx",
    contents: `
      import React from 'react';
      import {createRoot} from 'react-dom/client';
      import {SprintLaneView} from '@/components/game/race-live-lab';
      const root = createRoot(document.getElementById('root'));
      const colors = ['#eb635e','#51b9a9','#e9c858','#9d92df','#eea56d','#6ebfe6'];
      const riders = Array.from({length:6},(_,team)=>['sprinter','leadout'].map(role=>({
        id:role+'-'+team, name:(role==='sprinter'?'Sprint':'Pilot')+' Rider'+team,
        teamId:'team-'+team, teamName:'Team '+team, role,
        teamPrimaryColor:colors[team], teamSecondaryColor:'#ffffff',
        countryCode:'BE', age:25, form:90, morale:70,
        ratings:{flat:75,mountain:45,hills:55,cobbles:60,downhill:65,sprint:role==='sprinter'?90-team:60,
          acceleration:80,timeTrial:55,prologue:60,endurance:70,resistance:75,recovery:70,breakaway:50},
      }))).flat();
      const results = [...riders].sort((a,b)=>a.role===b.role?a.id.localeCompare(b.id):a.role==='sprinter'?-1:1)
        .map((rider,index)=>({riderId:rider.id,rank:index+1,status:'finished',elapsedTimeSeconds:14000,
          gapToWinnerSeconds:0,energyAfter:60,injury:null,abandonment:null}));
      const group = {id:'peloton',type:'peloton',gapToLeaderSeconds:0,riderIds:riders.map(r=>r.id)};
      const baseSimulation = {stageId:'offline-sprint',resolvedRiders:riders,results,
        timeline:[{segmentNumber:20,groups:[group]}],primes:[],mountainPoints:{},sprintPoints:{}};
      const scenario={contenderIds:riders.map(r=>r.id),decisiveContenderIds:[],droppedRiderIds:[],
        entryLeaderIds:[],entryGroupLabel:'Peloton',entryGroups:[],lateJoiners:[]};
      const segment={segmentNumber:20,surface:'asphalt',averageGradientPct:0};
      const weather={condition:'clear',rainIntensity:'none',temperatureC:20,windSpeedKph:0,
        windDirection:'tailwind',windIntensity:'calm',isWet:false};
      window.leaveSprint=()=>root.render(null);
      window.mountSprint=({seed='sprint-ui-0',metersRemaining=3000,finishPassageProgress=0})=>{
        window.sprintFixtureFingerprint=JSON.stringify(baseSimulation);
        root.render(<main><SprintLaneView simulation={{...baseSimulation,seed}}
          riderById={new Map(riders.map(r=>[r.id,r]))} segment={segment} scenario={scenario}
          finalSegmentMeters={5000} metersRemaining={metersRemaining}
          finishPassageProgress={finishPassageProgress} weather={weather}/></main>);
      };
    `,
  },
  plugins: [{
    name: "private-sprint-component-test-export",
    setup(builder) {
      // Keep the product component private; expose it only in this test bundle.
      builder.onLoad({ filter: /[\\/]components[\\/]game[\\/]race-live-lab\.tsx$/ }, ({ path }) => ({
        loader: "tsx", resolveDir: join(process.cwd(), "components/game"),
        contents: `${readFileSync(path, "utf8")}\nexport { SprintLaneView };`,
      }));
    },
  }],
  bundle: true, write: false, outfile: 'sprint.js', platform: "browser", format: "iife", jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
});

const browser = await chromium.launch({ executablePath, headless: true });
const measurements = [];
let checks = 0;
const check = (condition, message) => { assert(condition, message); checks++; };
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: 850 }, isMobile: width < 768,
      hasTouch: width < 768, deviceScaleFactor: width < 768 ? 3 : 1,
    });
    let networkCalls = 0;
    await context.route("**/*", route => { networkCalls++; return route.abort(); });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.setContent("<meta name='viewport' content='width=device-width, initial-scale=1'><div id='root'></div>");
    await page.addStyleTag({ content: css.css });
    await page.addStyleTag({ content: bundle.outputFiles.find(file => file.path.endsWith('.css')).text });
    // Older mobile engines can reject ScrollToOptions at the first overhead shot.
    // The full race must stay mounted and the camera must still follow the trains.
    if (width < 768) await page.evaluate(() => {
      const originalScroll = Element.prototype.scrollTo;
      Element.prototype.scrollTo = function (...args) {
        if (this.getAttribute("role") === "region" && typeof args[0] === "object") {
          throw new TypeError("Unsupported scroll options");
        }
        return originalScroll.apply(this, args);
      };
    });
    await page.addScriptTag({ content: bundle.outputFiles.find(file => file.path.endsWith('.js')).text });
    check(errors.length === 0, `${width}: bundle initializes (${errors})`);
    const mount = async props => {
      await page.evaluate(value => window.mountSprint(value), props);
      await page.locator("[data-sprint-team-lane]").first().waitFor();
      await page.waitForTimeout(30);
      // Measure actual positions after the rider transitions, independently
      // of the size and coordinate system used for each moving layer.
      if (props.metersRemaining === 0) await page.evaluate(async () => {
        await Promise.all([...document.querySelectorAll('[data-finish-rider-id]')]
          .flatMap(el => el.getAnimations().map(anim => anim.finished)));
      });
      return page.evaluate(() => ({
        helicopter: !!document.querySelector("[data-race-helicopter]"),
        lanes: [...document.querySelectorAll('[data-sprint-team-lane]')].map(el=>el.dataset.sprintTeamLane),
        riders: [...document.querySelectorAll('[data-finish-rider-id]')].map(el=>({
          id:el.dataset.finishRiderId,rank:Number(el.dataset.finishRank),role:el.dataset.sprintRiderRole,
          x:new DOMMatrixReadOnly(getComputedStyle(el).transform).m41 / el.offsetParent.clientWidth * 100,
          layerFraction:el.offsetWidth * el.offsetHeight / (el.offsetParent.clientWidth * el.offsetParent.clientHeight),
          hasSvg:!!el.querySelector('svg[role="img"]'),
        })),
        favoriteText:[...document.querySelectorAll('p')].find(el=>el.textContent.startsWith('Sprinteurs :'))?.textContent,
        fingerprint:window.sprintFixtureFingerprint,
      }));
    };
    const initial = await mount({ seed: 'sprint-ui-0', metersRemaining: 3000 });
    check(errors.length === 0, `${width}: sprint mounts without a camera error (${errors})`);
    if (width < 768) check(await page.locator('[role="region"]').first().evaluate(el => el.scrollLeft < 0),
      "Mobile camera has framed the trains even without ScrollToOptions");
    check(initial.lanes.length === 6, `${width}: six distinct team lanes`);
    check(new Set(initial.lanes).size === 6, `${width}: no duplicate lanes`);
    check(initial.riders.length === 12 && initial.riders.every(rider=>rider.hasSvg), `${width}: real cyclist sprites preserved`);
    check(initial.riders.every(rider=>rider.layerFraction > 0 && rider.layerFraction < .03),
      `${width}: no full-track layers per rider`);
    if (width < 768) check(await page.locator('.cm-race-visual-overlay [class*="backdrop-blur"]').first()
      .evaluate(el=>getComputedStyle(el).backdropFilter === "none"), "Mobile counters do not blur the sprint");
    check(initial.riders.filter(rider=>rider.role==='leadout').length === 6, `${width}: all leadout riders preserved`);
    for (const metersRemaining of [120, 0]) {
      const current = await mount({ seed: 'sprint-ui-0', metersRemaining });
      check(JSON.stringify(current.lanes) === JSON.stringify(initial.lanes), `${width}/${metersRemaining}: phase-stable lanes`);
      check(current.favoriteText === initial.favoriteText, `${width}/${metersRemaining}: phase-stable displayed sprinter list`);
      check(current.fingerprint === initial.fingerprint, `${width}: fixture unchanged`);
    }
    for (const seconds of [0.08, 0.24, 0.40, 0.56, 0.72, 0.88]) {
      const current = await mount({ seed: 'sprint-ui-0', metersRemaining: 0, finishPassageProgress: seconds / 5 });
      const crossed = current.riders.filter(row=>row.role==='sprinter' && row.x > 84).map(row=>row.rank).sort((a,b)=>a-b);
      const expectedCount = Math.min(6, Math.floor(seconds / 0.16)+1);
      check(JSON.stringify(crossed) === JSON.stringify(Array.from({length:expectedCount},(_,index)=>index+1)),
        `${width}/${seconds}s: official finish order preserved (${crossed})`);
    }
    const winnerLanes = new Set();
    for (let seedIndex=0;seedIndex<12;seedIndex++) {
      const current = await mount({seed:`sprint-ui-${seedIndex}`,metersRemaining:120});
      check(!current.helicopter, `${width}: no helicopter in the overhead finish`);
      winnerLanes.add(current.lanes.indexOf('team-0'));
      check(current.favoriteText === `Sprinteurs : ${current.lanes.map(id=>'Rider'+id.slice(5)).join(' · ')}`,
        `${width}: displayed sprinters use visual rather than finish order`);
    }
    check(winnerLanes.size >= 4, `${width}: winner moves between lanes across races`);
    // Re-enter from the previous segment twice in the same tab, as in a replay.
    for (let attempt = 1; attempt <= 2; attempt++) {
      await mount({seed:'sprint-ui-0',metersRemaining:0,finishPassageProgress:1});
      await page.evaluate(() => window.leaveSprint());
      await page.locator('[data-finish-rider-id]').first().waitFor({state:'detached'});
      const replay = await mount({seed:'sprint-ui-0',metersRemaining:3000});
      check(JSON.stringify(replay.lanes) === JSON.stringify(initial.lanes), `${width}/${attempt}: replay keeps original lane assignment`);
      check(replay.riders.length === initial.riders.length && replay.riders.every(rider=>rider.layerFraction < .03),
        `${width}/${attempt}: replay keeps a single set of compact rider layers`);
    }
    // Let the replay camera settle on the trains, without manual panning.
    if (width < 768) await page.waitForTimeout(600);
    const drawn = await page.evaluate(() => {
      const viewport=document.querySelector('.cm-race-visual-viewport').getBoundingClientRect();
      const region=document.querySelector('[role="region"]').getBoundingClientRect();
      const visibleLeft=Math.max(0,region.left),visibleRight=Math.min(innerWidth,region.right);
      const riders=[...document.querySelectorAll('[data-finish-rider-id]')].map(el=>{
        const rect=el.querySelector('svg[role="img"]').getBoundingClientRect();
        return {id:el.dataset.finishRiderId,x:rect.x,y:rect.y,width:rect.width,height:rect.height,
          opacity:Number(getComputedStyle(el).opacity),
          onScreen:rect.right>visibleLeft&&rect.left<visibleRight&&rect.top>=viewport.top&&rect.bottom<=viewport.bottom};
      });
      return {viewport:{width:viewport.width,height:viewport.height},riders,
        scrollWidth:document.documentElement.scrollWidth,pageWidth:innerWidth};
    });
    check(drawn.riders.every(rider=>rider.width>0&&rider.height>0&&rider.opacity>0), `${width}: every cyclist has visible drawing dimensions/opacity`);
    check(drawn.riders.filter(rider=>rider.onScreen).length===12, `${width}: all cyclists visible with automatic framing`);
    check(drawn.scrollWidth<=drawn.pageWidth, `${width}: horizontal scrolling confined to race region`);
    check(errors.length === 0, `${width}: no browser errors (${errors})`);
    check(networkCalls === 0, `${width}: no network requests`);
    measurements.push({width,lanes:initial.lanes,winnerLanes:[...winnerLanes],riders:initial.riders.length,networkCalls,drawn});
    if (artifactDirectory) {
      mkdirSync(artifactDirectory,{recursive:true});
      await page.screenshot({path:join(artifactDirectory,`sprint-${width}.png`),fullPage:true});
      await page.locator('.cm-race-visual-viewport').screenshot({path:join(artifactDirectory,`sprint-${width}-road.png`)});
    }
    await context.close();
  }
} finally {
  await browser.close();
}
const result={checks,measurements};
if(artifactDirectory) writeFileSync(join(artifactDirectory,'sprint-ui-checks.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));
