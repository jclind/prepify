import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { handleUpload } from './handler'

type Bucket = Parameters<typeof handleUpload>[0]

const NAME = 'recipeImages/u1/photo'
const COPIES = [`${NAME}_400x400`, `${NAME}_800x800`, `${NAME}_1600x1600`]
const upload = { name: NAME, bucket: 'b', contentType: 'image/jpeg', generation: '1' }

const httpError = (code: number) => Object.assign(new Error(`HTTP ${code}`), { code })

// A bucket in memory with the generation rules the handler relies on. `onSave`
// runs after each write, to change the bucket in the middle of a resize.
async function fakeBucket(onSave: (bucket: Map<string, number>) => void = () => {}) {
  const photo = await sharp({ create: { width: 40, height: 20, channels: 3, background: '#c33' } })
    .jpeg()
    .toBuffer()
  const files = new Map<string, number>([[NAME, 1]])
  let generation = 100
  const bucket = {
    file(name: string, options: { generation?: string | number } = {}) {
      const live = () =>
        files.has(name) &&
        (options.generation === undefined || files.get(name) === Number(options.generation))
      return {
        name,
        metadata: {} as { generation?: string },
        async download() {
          if (!live()) throw httpError(404)
          return [photo]
        },
        async exists() {
          return [live()]
        },
        async save() {
          files.set(name, ++generation)
          this.metadata = { generation: String(generation) }
          onSave(files)
        },
        async delete({ ifGenerationMatch }: { ifGenerationMatch?: string }) {
          if (!files.has(name)) throw httpError(404)
          if (files.get(name) !== Number(ifGenerationMatch)) throw httpError(412)
          files.delete(name)
        },
      }
    },
  }
  return { bucket: bucket as unknown as Bucket, files }
}

test('an upload that stays put keeps its copies', async () => {
  const { bucket, files } = await fakeBucket()
  assert.equal(await handleUpload(bucket, upload, 0), true)
  assert.deepEqual([...files.keys()].sort(), [NAME, ...COPIES].sort())
})

test('an upload deleted while it is being resized leaves no copies', async () => {
  const { bucket, files } = await fakeBucket(f => f.delete(NAME))
  assert.equal(await handleUpload(bucket, upload, 0), true)
  assert.deepEqual([...files.keys()], [])
})

test('an upload deleted just after the copies are written leaves none either', async () => {
  const { bucket, files } = await fakeBucket()
  const running = handleUpload(bucket, upload, 300)
  while (files.size < 4) await new Promise(r => setTimeout(r, 5))
  files.delete(NAME)
  await running
  assert.deepEqual([...files.keys()], [])
})

test('an upload already gone when the function starts writes nothing', async () => {
  const { bucket, files } = await fakeBucket()
  files.delete(NAME)
  assert.equal(await handleUpload(bucket, upload, 0), true)
  assert.deepEqual([...files.keys()], [])
})

test("a replaced upload keeps the new upload's copies", async () => {
  // Generation 2 is a new file at the same path, and its own run has already
  // written the 400 copy over this run's.
  const { bucket, files } = await fakeBucket()
  const running = handleUpload(bucket, upload, 300)
  while (files.size < 4) await new Promise(r => setTimeout(r, 5))
  files.set(NAME, 2)
  files.set(COPIES[0], 999)
  await running
  assert.deepEqual([...files.keys()].sort(), [NAME, COPIES[0]].sort())
})
