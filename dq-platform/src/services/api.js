import axios from 'axios'
const api = axios.create({
 baseURL: import.meta.env.VITE_API_URL
})
export const getSummary        = ()    => api.get('/summary')
export const getDatamart       = (nom) => api.get(`/datamart/${nom}`)
export const getHistory        = ()    => api.get('/history')
export const getTimeline       = ()    => api.get('/timeline')
export const lancerChecking    = (nbJours=30) => api.post('/checking/lancer', { nb_jours: nbJours })
export const getCheckingStatus = ()    => api.get('/checking/status')