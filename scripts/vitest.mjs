#!/usr/bin/env node
/**
 * Lanceur Vitest.
 *
 * Sous Windows, un terminal ouvert par un éditeur démarre parfois avec une casse de lecteur
 * incohérente (« d:\ » vs « D:\ »), faisant échouer la résolution du runner Vitest.
 */
import { realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

process.chdir(realpathSync.native(process.cwd()))

const require = createRequire(`${process.cwd()}/package.json`)
const vitestPackage = require.resolve('vitest/package.json')
await import(pathToFileURL(vitestPackage.replace(/package\.json$/, 'vitest.mjs')).href)
