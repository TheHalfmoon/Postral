const fs = require('node:fs')
const path = require('node:path')
const deps = path.resolve(process.env.POSTRAL_UI_DEPS || 'D:/Postral-work/ui', 'node_modules')
const esbuild = require(path.join(deps, 'esbuild'))
const read = name=>fs.readFileSync(path.join(__dirname,name),'utf8')
const bundle = esbuild.buildSync({absWorkingDir:__dirname,entryPoints:['studio.ts'],bundle:true,write:false,minify:true,target:'es2021',nodePaths:[deps],metafile:true})
if(!Object.keys(bundle.metafile.inputs).some(s=>s.includes('twitter-text/'))) throw Error('Missing twitter-text')
const icon = 'data:image/svg+xml;base64,'+Buffer.from(read('icon.svg')).toString('base64')
const html = `<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Postral · Studio</title>
<link rel="icon" href="${icon}">
<style>${read('studio.css')}</style>
</head>
<body>
<main id="app"><p role="status">Opening Postral… <bdi>جارٍ فتح بوسترال…</bdi></p></main>
<dialog aria-labelledby="dialogTitle"></dialog>
<div id="toast" role="status"></div>
<template id="mark"><img width="36" height="36" src="${icon}" alt=""><b dir="ltr">Postral</b></template>
<script>${bundle.outputFiles[0].text}</script></body></html>`
fs.writeFileSync(path.join(__dirname,'index.html'),html)
console.log('index.html',Buffer.byteLength(html),'bytes')
