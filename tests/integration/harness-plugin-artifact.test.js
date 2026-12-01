/**
 * Harness 插件安装件（产物）契约测试
 *
 * 保护的不变量（ExecPlan `2026-09-29-harness-plugin-package` Design / Spec §6 的 a–f）：
 * 本仓库只凭构建脚本就能产出一个宿主可接受的插件包——安装件 manifest 没有工作区依赖、
 * peer 范围与宿主线一致、patch 行按包名引用、宿主半边是能被 Node 直接加载的 JS、
 * 客户端半边只 `require` 宿主基线模块表里的名字并按宿主 Loader 的规则解包、
 * 构建只读本仓库且产物里没有本机路径。
 *
 * 这里只证明形状，不证明真实宿主接受它（那是 ExecPlan 的 K 行）。测试不依赖宿主运行时、
 * 不触网；预期值（peer 范围、基线模块表、导出映射）全部是本文件自带的字面量，
 * 不 import 构建脚本的常量，否则构建与测试会一起错。
 */

import '../fixtures/resolution-preflight.mjs';
import { markdownDocument } from '../fixtures/markdown-vm.mjs'

import assert from 'node:assert/strict'
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile, symlink } from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import vm from 'node:vm'
import { spawnSync } from 'node:child_process'

import { parse as parseYaml } from 'yaml'
import { Context } from '@deepseek-ai/cordis'

import { build } from '../../apps/harness-plugin/scripts/build.mjs'
import { BASELINE_VERSION } from '@harness-projects/storage-sqlite'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

// 独立预期（取值依据：ExecPlan Design / Spec §2、§4、§6，Decision Log D20）

/** 宿主线 0.2.0-rc.2：所有 `@deepseek-ai/dsh` / `dsh-*` peer 的唯一取值（D20）。 */
const EXPECTED_DSH_PEER_RANGE = '~0.2.0-rc.2'
const EXPECTED_CORDIS_PEER_RANGE = '~4.0.4'

const EXPECTED_PEER_KEYS = [
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-ui-layout',
  '@deepseek-ai/dsh-client-ui-sidebar',
  '@deepseek-ai/dsh-client-ui-slots',
]

const EXPECTED_EXPORTS = {
  '.': './lib/index.js',
  './client': './lib/client.js',
  './package.json': './package.json',
  './cordis.patch.yml': './cordis.patch.yml',
}

/**
 * 浏览器模块系统预置的 9 个模块名（宿主 0.2.0-rc.2 的基线表函数 `rM()`；
 * 键与 0.1.7-rc.2 的 `WS()` 相同，ExecPlan F6）。client bundle 的 `require` 只能取这些名字。
 */
const CLIENT_BASELINE = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-dockkit',
]

/** 记录型 `createElement`：把调用还原成 `{ type, props, children }` 节点。 */
const recordingReact = { createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }) }
// 真实 React 取自 ui 包的解析位置（bundle 内的 `require('react')` 与渲染器必须是同一个实例）。
const uiRequire = createRequire(path.join(repoRoot, 'packages/ui/package.json'))
const realReact = uiRequire('react')
const { renderToStaticMarkup } = uiRequire('react-dom/server')

/** 一个合法的开场 baseline 帧：一个工作区、一条可见条目、读取能力可用。 */
const BASELINE_FRAME = {
  kind: 'baseline',
  baseline: {
    generation: 'host-artifact',
    workspace: { id: 'workspace-1', name: 'Artifact workspace' },
    capabilities: [{ key: 'planning.item.read', access: 'available' }],
    source: { revision: 1, freshness: 'fresh', authority: 'provider', reason: undefined },
    revision: 1,
    entities: [{
      entityId: 'entity-1', kind: 'work_item', planningStatus: 'todo', derived: [], source: { revision: 1, freshness: 'fresh', authority: 'provider', reason: undefined },
      content: { contentKind: 'work_item', title: 'Artifact item', body: 'body', bindingId: 'binding-1', externalKind: 'issue', externalId: 'issue-1' },
    }],
  },
}

const PANEL_ID = 'harness-projects'
const PANEL_TITLE = 'Harness Projects'
const HOST_READY_LINE = '[harness-projects] host ready'

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'))
}

/** 递归列出目录下所有文件（相对路径，POSIX 分隔符）。 */
async function listFiles(dir) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  const files = entries.filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name))
  return files.map((file) => path.relative(dir, file).split(path.sep).join('/')).sort()
}

/**
 * 复刻宿主 Loader 的 `unwrapExports`（cordis-plugin-loader `lib/index.js:663-668`，ExecPlan F8；0.1.7-rc.2 与
 * Desktop 0.2.0-rc.2 自带的 1.0.5 行号、内容相同）。esbuild 的 CJS 输出带 `__esModule`、没有 `default`，被当作插件对象本身。
 */
function unwrapExports(exports) {
  if (exports === null || exports === undefined) return exports
  exports = exports.default ?? exports
  if (!exports.__esModule) return exports
  return exports.default ?? exports
}

/**
 * 在 `node:vm` 里执行 client bundle，模拟宿主浏览器的 `window.__ModuleLoader__.load`（上下文带浏览器本有的 `setTimeout` /
 * `clearTimeout`，监督者排定重开要用）。`require` 只回答基线键：`react` 缺省返回记录型 `createElement`，传入 `react` 时返回它
 * （真实渲染用），其余基线键返回空对象，非基线一律抛出与宿主同形的错误。
 */
async function evaluateClientBundle(clientFile, console = globalThis.console, { react = recordingReact, clock = globalThis } = {}) {
  const code = await readFile(clientFile, 'utf8')
  const loadCalls = []
  const requested = []
  const window = { __ModuleLoader__: { load: (descriptor) => loadCalls.push(descriptor) } }
  const context = vm.createContext({ window, console, document: markdownDocument, crypto: globalThis.crypto, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout })
  vm.runInContext(code, context, { filename: clientFile })

  const stubRequire = (id) => {
    requested.push(id)
    if (!CLIENT_BASELINE.includes(id)) throw new Error(`require("${id}") missed the module table`)
    return id === 'react' ? react : id === 'react/jsx-runtime' ? uiRequire(id) : {}
  }

  assert.equal(loadCalls.length, 1, 'client bundle 必须恰好调用一次 window.__ModuleLoader__.load')
  const [descriptor] = loadCalls
  assert.equal(typeof descriptor.factory, 'function')
  return { code, descriptor, exported: unwrapExports(descriptor.factory(stubRequire)), requested, json: vm.runInContext('(text) => JSON.parse(text)', context) }
}

describe('Harness 插件安装件契约', () => {
  let tmpRoot
  let outDir
  let packageDir
  let result
  let sourceManifest
  let rootManifest

  before(async () => {
    tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'harness-plugin-artifact-'))
    outDir = path.join(tmpRoot, 'out')
    sourceManifest = await readJson(path.join(repoRoot, 'apps/harness-plugin/package.json'))
    rootManifest = await readJson(path.join(repoRoot, 'package.json'))
    result = await build({ outDir })
    packageDir = path.join(outDir, 'package')
  })

  after(async () => {
    if (tmpRoot) await rm(tmpRoot, { recursive: true, force: true })
  })

  describe('a. 安装件 manifest 是宿主可安装的、没有工作区依赖的白名单产物', () => {
    let manifest
    let manifestText

    before(async () => {
      manifestText = await readFile(path.join(packageDir, 'package.json'), 'utf8')
      manifest = JSON.parse(manifestText)
    })

    it('身份字段取自源 manifest 与仓库根，且保持私有 ESM 包', () => {
      assert.equal(manifest.name, sourceManifest.name)
      assert.equal(manifest.version, sourceManifest.version)
      assert.equal(manifest.license, rootManifest.license)
      assert.equal(manifest.private, true)
      assert.equal(manifest.type, 'module')
      assert.equal(manifest.main, './lib/index.js')
    })

    it('构建返回的 manifest 就是写到磁盘上的那一份', () => {
      assert.deepEqual(result.manifest, manifest)
    })

    it('exports 恰好是四个键，且含宿主定位 manifest 所需的 ./package.json', () => {
      assert.deepEqual(manifest.exports, EXPECTED_EXPORTS)
    })

    it('files 覆盖包目录里的每个产出，且每一项都真实存在', async () => {
      const produced = (await listFiles(packageDir)).filter((file) => file !== 'package.json')
      assert.ok(produced.length > 0, '包目录里没有产出')
      for (const file of produced) {
        assert.ok(manifest.files.includes(file), `产出 ${file} 没有列进 files`)
      }
      for (const file of manifest.files) {
        assert.ok(produced.includes(file), `files 列出的 ${file} 不存在`)
      }
      for (const target of Object.values(manifest.exports)) {
        assert.ok(
          target === './package.json' || produced.includes(target.replace(/^\.\//, '')),
          `exports 目标 ${target} 不存在`,
        )
      }
    })

    it('没有 dependencies / devDependencies，全文没有 workspace: 协议', () => {
      assert.equal('dependencies' in manifest, false)
      assert.equal('devDependencies' in manifest, false)
      assert.equal(manifestText.includes('workspace:'), false)
    })

    it('dsh 块声明 web 客户端与 patch，patch 文件存在，inject 是 peer 的子集', async () => {
      assert.equal(manifest.dsh.client.platform, 'web')
      assert.equal(typeof manifest.dsh.bundle.patch, 'string')
      const patchFile = path.join(packageDir, manifest.dsh.bundle.patch)
      assert.ok((await listFiles(packageDir)).includes(path.relative(packageDir, patchFile)))

      const { inject } = manifest.dsh.client
      assert.ok(Array.isArray(inject) && inject.length > 0, 'dsh.client.inject 不能为空')
      for (const name of inject) {
        assert.ok(name in manifest.peerDependencies, `inject 项 ${name} 不是 peerDependencies 的键`)
      }
      assert.deepEqual(manifest.dsh.client.external ?? [], [], '#227 的 client 没有 dsh.client.external')
    })

    it('peer 与宿主线 0.2.0-rc.2 一致：dsh-* 全部取同一个范围，cordis 取 ~4.0.4', () => {
      const peers = manifest.peerDependencies
      assert.deepEqual(Object.keys(peers).sort(), EXPECTED_PEER_KEYS)

      const dshPeers = Object.keys(peers).filter(
        (name) => name === '@deepseek-ai/dsh' || name.startsWith('@deepseek-ai/dsh-'),
      )
      assert.ok(dshPeers.length >= 1, '没有任何 dsh-* peer 时兼容闸门直接放行，形同虚设')
      for (const name of dshPeers) {
        assert.equal(peers[name], EXPECTED_DSH_PEER_RANGE, `${name} 的范围不是 ${EXPECTED_DSH_PEER_RANGE}`)
      }
      assert.equal(peers['@deepseek-ai/cordis'], EXPECTED_CORDIS_PEER_RANGE)
    })
  })

  describe('b. patch 只插入一行、按包名引用本插件', () => {
    it('cordis.patch.yml 恰好一个 insert 行，id 为 harness-projects，name 等于包名', async () => {
      const patch = parseYaml(await readFile(path.join(packageDir, 'cordis.patch.yml'), 'utf8'))
      assert.ok(Array.isArray(patch), 'patch 顶层必须是列表')
      assert.equal(patch.length, 1)
      assert.deepEqual(Object.keys(patch[0]), ['insert'])
      assert.ok(Array.isArray(patch[0].insert))
      assert.equal(patch[0].insert.length, 1)
      const [row] = patch[0].insert
      assert.equal(row.id, PANEL_ID)
      assert.equal(row.name, sourceManifest.name)
    })
  })

  describe('c. 宿主半边是 Node 可直接加载的 JS', () => {
    let installedRoot
    let hostText
    let hostCleanup

    before(async () => {
      installedRoot = path.join(tmpRoot, 'host', 'node_modules', ...sourceManifest.name.split('/'))
      await mkdir(path.dirname(installedRoot), { recursive: true })
      await cp(packageDir, installedRoot, { recursive: true })
      hostText = await readFile(path.join(packageDir, 'lib/index.js'), 'utf8')
      await symlink(path.dirname(path.dirname(fileURLToPath(import.meta.resolve('@deepseek-ai/cordis/package.json')))), path.join(tmpRoot, 'host', 'node_modules', '@deepseek-ai'), process.platform === 'win32' ? 'junction' : 'dir')
    })

    it('packed Host owner lease rejects the second Host and reopens after release in the selected runtime', async (t) => {
      const require = createRequire(path.join(tmpRoot, 'host', 'entry.cjs'))
      const profile = await realpath(await mkdtemp(path.join(tmpRoot, 'owner-profile-')))
      const result = spawnSync(process.env.HP_HOST_NODE ?? process.execPath, ['--input-type=module', '-e', `
        import assert from 'node:assert/strict';
        const plugin=await import(process.argv[1]);console.info=()=>{};
        async function load(){const effects=[],services=new Map();await plugin.apply({
          effect(run){effects.push(run())},provide(name,value){services.set(name,value);return()=>services.delete(name)},
          typert:{register:()=>()=>{}},get:name=>name==='profileContext'?{dir:process.argv[2]}:undefined});
          return{service:services.get('harnessProjects'),async dispose(){for(const stop of effects.splice(0).reverse())await stop()}}}
        const first=await load();let second;
        try{await assert.rejects(()=>load(),{code:'data_root_in_use',recoverable:true});await first.dispose();second=await load();
          assert.equal((await second.service.getWorkspaceSetup()).workspace,null);
          console.log(JSON.stringify({node:process.version,contended:true,reopened:true}));
        }finally{await second?.dispose();await first.dispose()}
      `, pathToFileURL(require.resolve(sourceManifest.name)).href, profile], { encoding: 'utf8', timeout: 30000 })
      assert.equal(result.status, 0, result.stderr)
      const evidence = JSON.parse(result.stdout.trim())
      assert.equal(evidence.contended, true); assert.equal(evidence.reopened, true)
      t.diagnostic(`packed Host owner runtime=${evidence.node}`)
    })

    it('装进 node_modules 后，包名、/package.json、/client 三个说明符都能解析', () => {
      const require = createRequire(path.join(tmpRoot, 'host', 'entry.cjs'))
      const main = require.resolve(sourceManifest.name)
      const manifestPath = require.resolve(`${sourceManifest.name}/package.json`)
      const clientPath = require.resolve(`${sourceManifest.name}/client`)
      assert.ok(main.endsWith(path.join('lib', 'index.js')))
      assert.ok(manifestPath.endsWith('package.json'))
      assert.ok(clientPath.endsWith(path.join('lib', 'client.js')))
    })

    it('import() 包名得到的 apply 是函数，inject 只要 typert，没有凭据服务时也在干净数据根上打出宿主就绪行并经包内 migrations 建库迁移、零工作区', async (t) => {
      const require = createRequire(path.join(tmpRoot, 'host', 'entry.cjs'))
      const hostModule = await import(pathToFileURL(require.resolve(sourceManifest.name)).href)
      assert.equal(typeof hostModule.apply, 'function')
      assert.deepEqual(hostModule.inject, ['typert'])

      const info = t.mock.method(console, 'info', () => {})
      const previousHome = process.env.DSH_HOME
      process.env.DSH_HOME = path.join(tmpRoot, 'profile')
      const effects = []
      const cordis = new Context()
      const services = new Map()
      await mkdir(process.env.DSH_HOME, { recursive: true })
      const context = {
        invocation: { peer: { id: 'artifact-peer' } },
        effect(callback) { effects.push(cordis.effect(callback)) },
        provide(name, value) { services.set(name, value); return () => services.delete(name) },
        typert: { register() { return async () => {} } },
        get(name) { return name === 'profileContext' ? { dir: process.env.DSH_HOME } : undefined }, // 宿主没有 credentials 服务：Host 照常加载
      }
      hostCleanup = async () => { for (const dispose of effects.reverse()) await dispose() }
      try {
        await hostModule.apply(context)
        const service = services.get('harnessProjects')
        assert.equal(typeof service.createChangeRequest, 'function', '当前 Host 产物含真实 PR 操作')
        assert.equal(typeof service.getChangeRequestOperation, 'function'); assert.equal(typeof service.resumeChangeRequest, 'function')
        assert.equal((await service.baseline()).workspace, undefined, '干净数据根：零工作区')
        assert.equal((await service.bootstrapWorkspace({ kind: 'agent', id: 'packaged-host' }, 'packaged-host-1')).writeState, 'failed', '没有工作区时命令是结构化失败')
        const db = new DatabaseSync(path.join(process.env.DSH_HOME, 'harness-projects', 'workspace.sqlite'), { readOnly: true })
        const versions = db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((row) => row.version)
        const integrity = db.prepare('PRAGMA integrity_check').get().integrity_check
        const orphans = db.prepare('PRAGMA foreign_key_check').all()
        db.close()
        assert.deepEqual(versions, [BASELINE_VERSION], '包内 migrations 完成单一基线记账（恰好一行）')
        assert.equal(integrity, 'ok', 'packed Host 用单资产建出的库通过 integrity_check')
        assert.deepEqual(orphans, [], 'packed Host 建出的库没有悬空外键')
        const generatorPrototype = Object.getPrototypeOf(Object.getPrototypeOf((async function* () {})()))
        const originalReturn = generatorPrototype.return, completed = []
        t.mock.method(generatorPrototype, 'return', async function (...args) {
          const result = await originalReturn.apply(this, args)
          completed.push(this)
          return result
        })
        const parked = service.watch(new AbortController().signal)
        assert.equal((await parked.next()).value.kind, 'baseline')
        await effects.at(-1)(); await effects.at(-1)()
        assert.equal(completed.length, 2, 'packed Host unload completes controller source and remote wrapper before consumer resumes')
        assert.equal(new Set(completed).size, 2, 'neither owned generator is returned twice')
        const diagnostics = await readFile(path.join(process.env.DSH_HOME, 'harness-projects', 'diagnostics.log'), 'utf8')
        assert.doesNotMatch(diagnostics, /shutdownDeadlineExceeded|shutdownFailed/)
        assert.equal(services.size, 0)
        await assert.rejects(service.baseline(), /卸载/)
        await hostModule.apply(context)
        assert.equal((await services.get('harnessProjects').baseline()).workspace, undefined, '同 artifact 原库可以重新加载')
        const reopened = new DatabaseSync(path.join(process.env.DSH_HOME, 'harness-projects', 'workspace.sqlite'), { readOnly: true })
        try { assert.deepEqual(reopened.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((row) => row.version), [BASELINE_VERSION], '二次 open 不再迁移：账本仍是单行') } finally { reopened.close() }
      } finally {
        if (previousHome === undefined) delete process.env.DSH_HOME
        else process.env.DSH_HOME = previousHome
      }
      const lines = info.mock.calls.map((call) => call.arguments.join(' '))
      assert.ok(lines.includes(HOST_READY_LINE), `没有打出 ${HOST_READY_LINE}，实际：${JSON.stringify(lines)}`)
    })

    after(async () => { await hostCleanup?.() })

    it('宿主半边的模块说明符里没有工作区包、.ts 与 file:，目录收录的 provider 在宿主输入里而 fake provider 不在', () => {
      // 只看 import / require 形式的说明符：未压缩产物的注释与字符串里出现 `.ts` 文件名不是说明符。
      const specifiers = [...hostText.matchAll(/(?:\brequire\s*\(|\bimport\s*\(|\bfrom\s*|\bimport\s*)(["'`])([^"'`\n]+)\1/g)].map((match) => match[2])
      assert.ok(specifiers.some((specifier) => specifier.startsWith('node:')), '没有扫到任何说明符，本断言空转')
      assert.deepEqual(specifiers.filter((specifier) => /^@harness-projects\/|\.tsx?$|^file:/.test(specifier)), [])
      const inputs = Object.keys(result.metafiles.host.inputs)
      for (const prefix of ['packages/providers/planning-github-projects/', 'packages/providers/development-local-git/', 'packages/providers/development-github/', 'packages/providers/delivery-github-actions/']) assert.ok(inputs.some((input) => input.startsWith(prefix)), `宿主输入里没有目录收录的 ${prefix}`)
      assert.deepEqual(inputs.filter((input) => input.startsWith('packages/providers/fake/')), [])
    })
  })

  describe('d. 客户端半边是宿主 Loader 能物化的 __ModuleLoader__ 包装', () => {
    let evaluated

    before(async () => {
      evaluated = await evaluateClientBundle(path.join(packageDir, 'lib/client.js'))
    })

    it('load 描述符的 id 等于包名', () => {
      assert.equal(evaluated.descriptor.id, sourceManifest.name)
    })

    it('按宿主 unwrapExports 的规则解包后，恰好导出 apply 与 inject，且 inject 含 remote', () => {
      const { exported } = evaluated
      assert.equal(typeof exported.apply, 'function')
      assert.ok(Array.isArray(exported.inject))
      assert.ok([...exported.inject].includes('remote'))
      assert.deepEqual([...Object.keys(exported)].sort(), ['apply', 'inject'])
    })

    it('所有 require("…") 的参数都在宿主基线模块表里，factory 运行期也只取基线名', () => {
      const requiredInText = [...evaluated.code.matchAll(/\brequire\(\s*(["'`])([^"'`]+)\1\s*\)/g)].map(
        (match) => match[2],
      )
      for (const id of requiredInText) {
        assert.ok(CLIENT_BASELINE.includes(id), `bundle 文本 require 了非基线模块 ${id}`)
      }
      for (const id of evaluated.requested) {
        assert.ok(CLIENT_BASELINE.includes(id), `factory 运行期 require 了非基线模块 ${id}`)
      }
    })

    it('Loader 负控拒绝重复 load 和基线之外的 factory require', async () => {
      const code = await readFile(path.join(packageDir, 'lib/client.js'), 'utf8')
      const duplicate = path.join(tmpRoot, 'duplicate-loader.js')
      await writeFile(duplicate, `${code}\nwindow.__ModuleLoader__.load({ id: 'extra', factory() {} });`)
      await assert.rejects(evaluateClientBundle(duplicate), /恰好调用一次/)
      const unknown = path.join(tmpRoot, 'unknown-require.js')
      assert.match(code, /require\("react"\)/)
      await writeFile(unknown, code.replace(/require\("react"\)/, 'require("react/private")'))
      await assert.rejects(evaluateClientBundle(unknown), /missed the module table/)
    })
  })

  describe('e. 客户端先 mount Remote，在注入子 Context 里读 namespace 与 slots，并注册 main 面板与侧栏入口', () => {
    let registrations
    let injectedNames
    let contextNames
    let watched

    /**
     * `ctx.inject` 的 fiber 按 Cordis 4.0.4 建模（`Fiber._reload` / `_unload`）：回调在微任务里运行，期间登记的 effect 都属于这个
     * fiber；回调抛错时 fiber 只记日志（`apply` 不 reject），把 epoch 置 INACTIVE 并执行全部 disposer。`slots.inject` 的贡献是调用方
     * fiber 的 effect（dsh-client-ui-renderer 0.2.0-rc.2 `slots.inject`），随之撤回。卸载时每个 disposer 的异常各自捕获并记日志、
     * 不让卸载 reject（`_unload`）。`seen.fiberErrors` 是 fiber 记下的全部异常。`HARNESS_CORDIS` 指向宿主
     * `@deepseek-ai/cordis/lib/index.js` 时改用真实 `Context.inject` 交叉核对，异常取自 Cordis logger 的缓冲区（TD-060，CI 不设）。
     * 返回卸载函数。
     */
    async function openFiber(callback, seen) {
      if (process.env.HARNESS_CORDIS) {
        const { Context } = await import(pathToFileURL(process.env.HARNESS_CORDIS).href)
        const root = new Context()
        const fiber = root.inject([], callback)
        Object.defineProperty(seen, 'fiberErrors', { get: () => root.logger.buffer.filter((message) => message.type === 'error').map((message) => message.args[0]) })
        seen.settled = fiber.await().catch(() => undefined)
        return () => fiber.dispose()
      }
      const disposers = []
      const unload = () => Promise.all(disposers.splice(0).map(async (dispose) => {
        try { await dispose() } catch (error) { seen.fiberErrors.push(error) }
      }))
      const fiberCtx = { effect: (execute) => { const dispose = execute(); disposers.push(dispose); return dispose } }
      seen.settled = Promise.resolve().then(() => callback(fiberCtx)).catch((error) => { seen.fiberErrors.push(error); return unload() })
      return unload
    }

    /**
     * 桩流只交付 `frame`（若有）这一个开场 baseline 项，之后挂起（next 永不结算），`ends` 时改为正常结束；`streamError` 让 `$stream` 同步抛错。
     * 页面用真实 React；监督者的计时器记入 `seen.timers`（不真等），`cancelled` 记取消。
     */
    async function applyClient({ frame, ends, streamError, setup, createChangeRequest, getChangeRequestOperation, resumeChangeRequest, failSlot = false } = {}) {
      const seen = { registrations: [], live: new Set(), injectedNames: [], contextNames: [], logs: [], streams: [], timers: [], fiberErrors: [] }
      const record = (level) => (...args) => seen.logs.push([level, ...args])
      const clock = {
        setTimeout: (_run, delayMs) => { const timer = { delayMs, cancelled: false }; seen.timers.push(timer); return timer },
        clearTimeout: (timer) => { timer.cancelled = true },
      }
      const { exported, json } = await evaluateClientBundle(path.join(packageDir, 'lib/client.js'), { info: record('info'), error: record('error') }, { react: realReact, clock })
      const exposed = new Set([...exported.inject])
      const child = (fiberCtx) => ({
        remote: {
          $stream(options) { // 桩流：只记 options 与 dispose 次数
            if (streamError) throw streamError
            const items = frame === undefined ? [] : [{ generation: 1, value: frame, accept: () => {} }]
            const stream = { options, disposed: 0, dispose: async () => { stream.disposed += 1 }, [Symbol.asyncIterator]: () => ({ next: () => items.length > 0 ? Promise.resolve({ done: false, value: items.shift() }) : ends ? Promise.resolve({ done: true, value: undefined }) : new Promise(() => {}) }) }
            seen.streams.push(stream)
            return stream
          },
          harnessProjects: { getChangeRequestOperation: async (...args) => json(JSON.stringify({ ok: true, value: await getChangeRequestOperation(...args) })), resumeChangeRequest: async (...args) => json(JSON.stringify({ ok: true, value: await resumeChangeRequest(...args) })), createChangeRequest: async (...args) => json(JSON.stringify({ ok: true, value: await createChangeRequest(...args) })), watch: (signal) => signal, // 原样返回 signal，供断言 open 转交的是同一个；Gateway JSON解码属于bundle所在realm
            getWorkspaceSetup: async () => json(JSON.stringify({ ok: true, value: setup ?? (frame ? { workspace: frame.baseline.workspace, planning: { state: 'confirmed', bindingId: 'binding-1', projectNodeId: 'PVT_artifact' } } : { workspace: null, planning: { state: 'unbound' } }) })),
            listWorkspaces: async () => json(JSON.stringify({ ok: true, value: { activeWorkspaceId: null, workspaces: [] } })), openWorkspace: async (workspaceId) => json(JSON.stringify({ ok: true, value: { state: 'activated', requestedWorkspaceId: workspaceId, activeWorkspaceId: workspaceId } })) },
        },
        effect: (execute, label) => fiberCtx.effect(execute, label),
        slots: {
          inject(name, callback) {
            seen.injectedNames.push(name)
            fiberCtx.effect(callback, `slots.inject(${name})`)
          },
          register(options, component) {
            if (failSlot) throw new Error('panel initialization failed')
            seen.registrations.push({ options: { ...options }, component })
            const key = `${options.name}:${options.key ?? options.id}`
            seen.live.add(key)
            return () => seen.live.delete(key)
          },
        },
      })
      let unload
      const rootDisposers = []
      seen.mountDisposals = 0
      const root = {
        remote: { $mount: async () => async () => { seen.mountDisposals++ } },
        effect(execute) { rootDisposers.push(execute()) },
        inject(names, callback) {
          seen.contextNames.push(...names)
          unload = openFiber((fiberCtx) => callback(child(fiberCtx)), seen)
        },
      }
      // 复刻 M17：根 Context 只暴露模块级 `inject` 声明过的服务，读别的属性就抛错。
      const ctx = new Proxy(
        {},
        {
          get(_target, property) {
            if (typeof property === 'symbol') return undefined
            if (['inject', 'effect', 'fiber', 'on'].includes(property) || exposed.has(property)) return root[property]
            throw new Error(`cannot get property "${String(property)}" without inject`)
          },
        },
      )
      await exported.apply(ctx)
      const unloadChild = await unload
      seen.unload = async () => { await unloadChild(); for (const dispose of rootDisposers) await dispose() }
      await seen.settled
      await new Promise((resolve) => setImmediate(resolve))
      return seen
    }

    before(async () => {
      ({ registrations, injectedNames, contextNames, ...watched } = await applyClient({ frame: BASELINE_FRAME }))
    })

    it('slots.inject 的名字恰好是 main 与 sidebar.panellist', () => {
      assert.deepEqual([...contextNames].sort(), ['remote.harnessProjects', 'slots'])
      assert.deepEqual([...injectedNames].sort(), ['main', 'sidebar.panellist'])
      assert.equal(registrations.length, 2)
    })

    it('child 初始化失败撤回 mount，根卸载不会重复释放', async () => {
      const seen = await applyClient({ failSlot: true })
      assert.equal(seen.fiberErrors.length, 1)
      assert.equal(seen.mountDisposals, 1)
      await seen.unload(); await seen.unload()
      assert.equal(seen.mountDisposals, 1)
      assert.equal(seen.live.size, 0)
    })

    it('真实 Cordis 在 mount 获取中卸载根，迟到 disposer 仍释放一次且不注入 child', async () => {
      const { exported } = await evaluateClientBundle(path.join(packageDir, 'lib/client.js'))
      let release, entered, disposals = 0
      const mounted = new Promise((resolve) => { entered = resolve }), acquired = new Promise((resolve) => { release = resolve })
      const root = new Context()
      root.provide('remote', { $mount: async () => { entered(); await acquired; return () => { disposals++ } } })
      const plugin = root.inject(['remote'], (ctx) => exported.apply(ctx))
      await mounted
      const stopped = plugin.dispose()
      let timer
      try { await Promise.race([stopped, new Promise((_, reject) => { timer = setTimeout(() => reject(Error('mount blocked root unload')), 500) })]); assert.equal(disposals, 0) }
      finally { clearTimeout(timer); release(); await stopped }
      await new Promise((resolve) => setImmediate(resolve))
      assert.equal(disposals, 1)
      assert.equal(root.logger.buffer.filter((message) => message.type === 'error').length, 0, '不得向已卸载根注册 effect/child')
      await plugin.dispose(); assert.equal(disposals, 1)
    })

    it('真实 Cordis 根拥有 mount；依赖移除后重新注入，初始化失败和重复卸载均只释放一次', async () => {
      const { exported } = await evaluateClientBundle(path.join(packageDir, 'lib/client.js'), { info() {}, error() {} })
      for (const fail of [false, true]) {
        const root = new Context(), live = new Set(); let mounts = 0, disposals = 0, child, failing = fail
        root.provide('remote', { $mount: async () => { mounts++; return async () => { disposals++ } } })
        root.provide('remote.harnessProjects', { getWorkspaceSetup: async () => ({ ok: true, value: { workspace: null, planning: { state: 'unbound' } } }) })
        const slots = { inject: (_name, run) => child.effect(run), register: (options) => {
          if (failing) throw Error('panel initialization failed')
          live.add(options.name); return () => live.delete(options.name)
        } }
        let removeSlots = root.provide('slots', slots)
        const load = () => root.inject(['remote'], async (ctx) => exported.apply({ fiber: ctx.fiber, on: ctx.on.bind(ctx), remote: ctx.remote, effect: ctx.effect.bind(ctx),
          inject: (names, run) => ctx.inject(names, (injected) => { child = injected; return run({ ...injected, remote: { harnessProjects: injected.remote.harnessProjects, $stream: () => { throw Error('offline') } }, slots: injected.slots, effect: injected.effect.bind(injected) }) }),
        }))
        let plugin = load()
        try {
          await plugin.await(); for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve))
          assert.equal(disposals, fail ? 1 : 0)
          if (!fail) {
            assert.equal(live.size, 2); await removeSlots(); await new Promise((resolve) => setImmediate(resolve))
            assert.equal(live.size, 0); assert.equal(disposals, 0, '依赖临时缺席不释放根 mount')
            removeSlots = root.provide('slots', slots)
            for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve))
            assert.equal(live.size, 2); assert.equal(mounts, 1)
          } else {
            await plugin.dispose(); assert.equal(disposals, 1)
            failing = false; plugin = load(); await plugin.await()
            for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve))
            assert.equal(live.size, 2); assert.equal(mounts, 2, '失败后根重载获得新 mount')
          }
        } finally { await plugin.dispose(); await plugin.dispose(); await removeSlots() }
        assert.equal(disposals, fail ? 2 : 1); assert.equal(live.size, 0)
      }
    })

    it('客户端经 $stream 打开 watch 一次，open 转交同一个 signal，卸载 effect 关闭它', async () => {
      const { streams } = watched
      const signal = new AbortController().signal
      assert.equal(streams[0].options.open(signal), signal)
      await watched.unload()
      assert.deepEqual([streams.length, streams[0].disposed, watched.live.size], [1, 1, 0])
    })

    it('$stream 同步抛错也不丢面板：监督者吸收并记 1 s 后重试，fiber 不卸载，卸载取消重试', async () => {
      const boom = new Error('boom')
      const seen = await applyClient({ streamError: boom })
      const errorLogs = () => seen.logs.filter(([level]) => level === 'error')
      assert.deepEqual([...seen.live].sort(), ['main:harness-projects', 'sidebar.panellist:harness-projects'])
      assert.deepEqual([seen.fiberErrors, errorLogs(), seen.timers.map(({ delayMs, cancelled }) => [delayMs, cancelled])], [[], [['error', '[harness-projects] watch failed', 'retry in 1000ms', boom]], [[1000, false]]])
      await seen.unload()
      assert.deepEqual([seen.live.size, seen.fiberErrors.length, errorLogs().length, seen.timers.map(({ cancelled }) => cancelled)], [0, 0, 1, [true]], '卸载撤回面板并取消待定重开，不再有第二行')
    })

    it('宿主没有报错就结束了流：同样排定 1 s 后重开，日志不打 undefined', async () => {
      const seen = await applyClient({ ends: true })
      assert.deepEqual([seen.logs, seen.timers.map(({ delayMs }) => delayMs)], [[['error', '[harness-projects] watch failed', 'retry in 1000ms', '流正常结束']], [1000]])
      await seen.unload()
    })

    it('main 注册的选项是 { name, key }，key 为 harness-projects', () => {
      const main = registrations.find((entry) => entry.options.name === 'main')
      assert.ok(main, '没有 main 注册')
      assert.deepEqual(main.options, { name: 'main', key: PANEL_ID })
    })

    it('sidebar.panellist 的 id 等于 main 的 key，label 是可访问名称 Harness Projects', () => {
      const entry = registrations.find((item) => item.options.name === 'sidebar.panellist')
      assert.ok(entry, '没有 sidebar.panellist 注册')
      assert.equal(entry.options.id, PANEL_ID)
      assert.equal(entry.options.label, PANEL_TITLE)
      assert.equal(typeof entry.options.order, 'number')
    })

    it('main 面板用真实 React 渲染：section[aria-label=Harness Projects] 里是监督者读数的工作项列表；入口图标是 aria-hidden 的 svg', () => {
      const main = registrations.find((entry) => entry.options.name === 'main')
      const markup = renderToStaticMarkup(realReact.createElement(main.component))
      const root = markup.match(/^<section(?=[\s>])[^>]*>/)?.[0]
      assert.ok(root, '主面板根必须是 section')
      assert.equal(root.match(/\saria-label="([^"]*)"/)?.[1], PANEL_TITLE, '根 section 保持精确的可访问名称')
      assert.ok(markup.includes('<a href="#/projects/workspace-1/items/entity-1">Artifact item</a>'), '标题是片段 href 的链接')

      const icon = registrations.find((entry) => entry.options.name === 'sidebar.panellist').component()
      assert.equal(icon.type, 'svg')
      assert.equal(String(icon.props['aria-hidden']), 'true')
    })

    it('当前 bundle 的独立 creator 可到达真实 Remote primitive 合同', async () => {
      const calls = [], reads = [], resumes = [], seen = await applyClient({ frame: BASELINE_FRAME, getChangeRequestOperation: async (...args) => { reads.push(args); return { workspaceId: 'workspace-1', workItemId: 'entity-1', repositoryId: 'repo', operation: { kind: 'operation', operationId: 'artifact-op', state: 'unknown', targetStamp: 'artifact-target', currentTarget: true, head: 'feature/work', base: 'main', title: 'Artifact PR', draft: false, issueRelation: 'none' } } }, resumeChangeRequest: async (...args) => { resumes.push(args); return { writeState: 'unknown', saving: false, authoritative: false } }, createChangeRequest: async (...args) => { calls.push(args); return { writeState: 'confirmed', saving: false, authoritative: true, value: { phase: 'confirmed', operationId: 'artifact-op', targetStamp: 'artifact-target', entityId: 'native-pr', ref: { bindingId: 'dev', objectKind: 'change_request', externalId: 'PR_1' } } } } })
      try {
        const creator = seen.registrations.find((entry) => entry.options.name === 'main').component().props.changeRequestCreator
        const result = await creator.submit({ workspaceId: 'workspace-1', workItemId: 'entity-1', repositoryId: 'repo', base: 'main', title: 'Artifact PR', body: '' })
        assert.equal(result.writeState, 'confirmed'); assert.equal(calls.length, 1)
        assert.deepEqual([...calls[0].slice(2)], ['entity-1', 'repo', 'main', 'Artifact PR', '', false, undefined, undefined])
        const scope = { workspaceId: 'workspace-1', workItemId: 'entity-1', repositoryId: 'repo' }
        assert.equal((await creator.operation(scope)).operation.operationId, 'artifact-op'); assert.equal((await creator.resume(scope, 'artifact-op')).writeState, 'unknown')
        assert.deepEqual([...reads[0].slice(1)], ['entity-1', 'repo', undefined]); assert.deepEqual([...resumes[0].slice(1)], ['entity-1', 'repo', 'artifact-op'])
      } finally { await seen.unload() }
    })

    it('新构建入口即使已有watch也受setup gate约束：空库可创建，local_only配置不伪报已连接', async () => {
      for (const [setup, text] of [[{ workspace: null, planning: { state: 'unbound' } }, '工作区名称'], [{ workspace: BASELINE_FRAME.baseline.workspace, planning: { state: 'configured', bindingId: 'binding-1', projectNodeId: 'PVT_artifact' } }, '配置已记录，正在读取项目']]) {
        const seen = await applyClient({ frame: BASELINE_FRAME, setup })
        try {
          const markup = renderToStaticMarkup(realReact.createElement(seen.registrations.find((entry) => entry.options.name === 'main').component))
          assert.ok(markup.includes(text)); assert.doesNotMatch(markup, /Saved|Artifact item/)
          assert.equal(markup.match(/<dt>规划<\/dt><dd>([^<]*)<\/dd>/)?.[1], setup.workspace ? '配置已记录，待确认' : '未绑定')
          if (setup.workspace) assert.match(markup, /宿主：已连接/)
        } finally { await seen.unload() }
      }
    })
  })

  describe('f. 构建只读本仓库且产物里没有本机路径', () => {
    it('两份 metafile 的每个 input 都是不以 .. 开头的相对路径', () => {
      for (const which of ['host', 'client']) {
        const inputs = Object.keys(result.metafiles[which].inputs)
        assert.ok(inputs.length > 0, `${which} metafile 没有 input`)
        for (const input of inputs) {
          assert.equal(path.isAbsolute(input), false, `${which} input 是绝对路径：${input}`)
          assert.equal(input.startsWith('..'), false, `${which} input 走出了仓库：${input}`)
        }
      }
    })

    it('产物文本与安装件 manifest 不含仓库根、临时构建目录与家目录的路径，也没有 source map', async () => {
      const roots = new Set([repoRoot, await realpath(repoRoot), outDir, await realpath(outDir)])
      const home = os.homedir()
      if (home.length > 1) roots.add(home)

      const files = await listFiles(packageDir)
      assert.equal(
        files.some((file) => file.endsWith('.map')),
        false,
        '安装件不应带 source map',
      )
      for (const file of files) {
        const text = await readFile(path.join(packageDir, file), 'utf8')
        assert.equal(text.includes('sourceMappingURL'), false, `${file} 含 sourceMappingURL`)
        for (const root of roots) {
          assert.equal(text.includes(root), false, `${file} 含本机路径 ${root}`)
        }
      }
    })
  })

  describe('g. packed Host 在两个项目上的创建/打开/切换/重开（#694）', () => {
    /** 把打包产物装进独立 node_modules，按宿主 Loader 的说明符解析出真实 packed lib。 */
    async function installPacked() {
      const installed = path.join(tmpRoot, 'packed-host', 'node_modules', ...sourceManifest.name.split('/'))
      await mkdir(path.dirname(installed), { recursive: true })
      await cp(packageDir, installed, { recursive: true })
      await symlink(path.dirname(path.dirname(fileURLToPath(import.meta.resolve('@deepseek-ai/cordis/package.json')))), path.join(tmpRoot, 'packed-host', 'node_modules', '@deepseek-ai'), process.platform === 'win32' ? 'junction' : 'dir')
    }
    async function loadPacked(profileDir) {
      const effects = [], services = new Map(), cordis = new Context()
      const context = {
        invocation: { peer: { id: 'packed-multiproject' } },
        effect(callback) { effects.push(cordis.effect(callback)) },
        provide(name, value) { services.set(name, value); return () => services.delete(name) },
        typert: { register() { return async () => {} } },
        // 宿主把已 canonicalize 的 profile 交给插件；packed Host 由它派生 dataPath。
        get(name) { return name === 'profileContext' ? { dir: profileDir } : undefined },
      }
      const require = createRequire(path.join(tmpRoot, 'packed-host', 'entry.cjs'))
      const hostModule = await import(pathToFileURL(require.resolve(sourceManifest.name)).href)
      await hostModule.apply(context)
      return { service: services.get('harnessProjects'), unload: async () => { for (const dispose of effects.splice(0).reverse()) await dispose() } }
    }

    it('真实 packed lib 建出两个项目、切 A↔B，并在同 dataPath 重开后恢复最后确认的项目，迁移账本仍单资产', async (t) => {
      t.mock.method(console, 'info', () => {})
      const profile = path.join(tmpRoot, 'packed-multiproject-profile')
      await mkdir(profile, { recursive: true })
      await installPacked()
      const first = await loadPacked(profile)
      // 干净 profile：零工作区 → Home；createWorkspace 由 wire 幂等键派生 id 并 create-and-switch。
      assert.equal((await first.service.baseline()).workspace, undefined, '干净数据根：零工作区')
      const createdA = await first.service.createWorkspace({ kind: 'user' }, 'packed-intent-a', '项目 A')
      assert.equal(createdA.writeState, 'local_only')
      const a = createdA.value.workspaceId
      const createdB = await first.service.createWorkspace({ kind: 'user' }, 'packed-intent-b', '项目 B')
      const b = createdB.value.workspaceId
      assert.notEqual(a, b, '两个不同幂等键派生出两个不同工作区')
      const catalogue = await first.service.listWorkspaces()
      assert.deepEqual(catalogue.workspaces.map((row) => [row.workspaceId, row.name]), [[a, '项目 A'], [b, '项目 B']], 'catalogue 按创建序返回两个项目')
      assert.equal((await first.service.baseline()).workspace.id, b, 'create-and-switch：B 已是当前装配')
      const switched = await first.service.openWorkspace(a)
      assert.deepEqual(switched, { state: 'activated', requestedWorkspaceId: a, activeWorkspaceId: a }, 'packed Host 在同一进程内 A→B→A')
      assert.equal((await first.service.baseline()).workspace.id, a)
      const dataPath = path.join(profile, 'harness-projects', 'workspace.sqlite')
      const db = new DatabaseSync(dataPath, { readOnly: true })
      try {
        assert.deepEqual(db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((row) => row.version), [BASELINE_VERSION], '两个项目与多次切换不新增迁移资产')
        assert.equal(db.prepare('SELECT count(*) AS n FROM workspace').get().n, 2, 'packed Host 只写两行工作区')
      } finally { db.close() }
      // 重开：同一 dataPath 重新加载 packed lib，恢复到最后一次成功确认的 A。
      await first.unload()
      const reopened = await loadPacked(profile)
      try {
        const setup = await reopened.service.getWorkspaceSetup()
        assert.deepEqual(setup.workspace, { id: a, name: '项目 A' }, 'packed Host 重开后恢复最后确认的项目')
        assert.equal(setup.restore, undefined, '恢复成功不带 restore')
        assert.equal((await reopened.service.listWorkspaces()).activeWorkspaceId, a)
        assert.deepEqual((await reopened.service.listWorkspaces()).workspaces.map((row) => row.workspaceId), [a, b], '重开不改变创建序')
        const again = new DatabaseSync(dataPath, { readOnly: true })
        try { assert.deepEqual(again.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((row) => row.version), [BASELINE_VERSION], '重开不重复记账') } finally { again.close() }
      } finally { await reopened.unload() }
    })
  })
})
