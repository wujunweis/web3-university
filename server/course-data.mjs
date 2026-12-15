import { keccak256, stringToHex } from 'viem'

export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function text(value, label, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max || value.includes('\0')) {
    throw new ApiError(400, `Enter ${label} between 1 and ${max} characters.`)
  }
  return value.trim()
}

function integer(value, label, max) {
  if (!Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new ApiError(400, `Enter a whole number from 1 to ${max} for ${label}.`)
  }
  return value
}

function mediaUrl(value, label) {
  const url = text(value, label, 2048)
  if (URL.canParse(url)) {
    const { protocol, username, password } = new URL(url)
    if (['http:', 'https:'].includes(protocol) && !username && !password) return url
  }
  throw new ApiError(400, `Use a direct HTTP or HTTPS link for ${label}.`)
}

function coverUrl(value) {
  if (typeof value === 'string' && /^\/images\/[a-zA-Z0-9_-]{1,100}\.(svg|webp|png|jpe?g)$/.test(value)) return value
  if (typeof value !== 'string' || !value.startsWith('data:')) return mediaUrl(value, 'the cover image')
  const match = /^data:image\/(jpeg|png|webp);base64,([a-zA-Z0-9+/]+=*)$/.exec(value)
  if (match) {
    const bytes = Buffer.from(match[2], 'base64')
    const valid = (match[1] === 'jpeg' && bytes.toString('hex', 0, 3) === 'ffd8ff') ||
      (match[1] === 'png' && bytes.toString('hex', 0, 8) === '89504e470d0a1a0a') ||
      (match[1] === 'webp' && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP')
    if (valid && bytes.length <= 1024 * 1024 && bytes.toString('base64') === match[2]) return value
  }
  throw new ApiError(400, 'Choose a PNG, JPEG or WebP cover of 1 MiB or less.')
}

export const localVideo = /^\/api\/media\/([a-zA-Z0-9_-]{1,100}\.mp4)$/

function lessonData(item, index, seed) {
  const label = 'lesson ' + (index + 1)
  const title = text(item?.title, label + ' title', 120)
  const minutes = integer(item?.minutes, label + ' minutes', 1440)
  const lesson = { title, minutes }
  if (item.text != null && item.text !== '') lesson.text = text(item.text, label + ' text', 20000)
  if (item.video != null && item.video !== '') {
    lesson.video = seed && typeof item.video === 'string' && localVideo.test(item.video)
      ? item.video : mediaUrl(item.video, label + ' video')
  }
  if (!lesson.text && !lesson.video) throw new ApiError(400, 'Add text or a video to ' + label + '.')
  return lesson
}

// Fixed field order gives the contract a deterministic commitment to exactly the saved content.
export function courseData(input, seed = false) {
  if (!Array.isArray(input.lessons) || !input.lessons.length || input.lessons.length > 50) {
    throw new ApiError(400, 'Add between 1 and 50 lessons.')
  }
  const { currency = 'YD' } = input
  if (!['YD', 'WJW'].includes(currency)) throw new ApiError(400, 'Choose YD or WJW for the course price.')
  const data = {
    title: text(input.title, 'a course title', 120),
    description: text(input.description, 'a description', 2000),
    category: text(input.category, 'a category', 50),
    level: text(input.level, 'a level', 30),
    instructor: text(input.instructor, 'an instructor name', 80),
    price: integer(input.price, 'the price in ' + currency, 1000000),
    cover: coverUrl(input.cover),
    lessons: input.lessons.map((item, index) => lessonData(item, index, seed)),
  }
  // Keep the original bytes for existing YD course commitments.
  if (currency === 'WJW') data.currency = currency
  return JSON.stringify(data)
}

export function contentHash(metadata) {
  return keccak256(stringToHex(metadata))
}
