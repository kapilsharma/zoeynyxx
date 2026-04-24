const LOCAL_KEY = 'author:data'

export const localAdapter = {
  name: 'local',
  async load() {
    const raw = localStorage.getItem(LOCAL_KEY)
    return raw ? JSON.parse(raw) : null
  },
  async save(data) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(data))
  },
}
