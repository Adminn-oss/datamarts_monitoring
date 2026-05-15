import { useState, useEffect } from 'react'
import Dashboard from './pages/Dashboard'
import Admin from './pages/Admin'

// Lit la page courante depuis l'URL (hash-based routing)
function getPageFromHash() {
  const hash = window.location.hash
  if (hash.startsWith('#/admin')) return { page: 'admin', nom: null }
  if (hash.startsWith('#/datamart/')) return { page: 'datamart', nom: hash.replace('#/datamart/', '') }
  if (hash.startsWith('#/timeline')) return { page: 'timeline', nom: null }
  return { page: 'dashboard', nom: null }
}

export default function App() {
  const [route, setRoute] = useState(getPageFromHash)

  useEffect(() => {
    function onHashChange() {
      setRoute(getPageFromHash())
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  function navigate(page, nom = null) {
    if (page === 'dashboard') window.location.hash = '/'
    else if (page === 'admin') window.location.hash = '/admin'
    else if (page === 'timeline') window.location.hash = '/timeline'
    else if (page === 'datamart' && nom) window.location.hash = `/datamart/${nom}`
    setRoute({ page, nom })
  }

  if (route.page === 'admin') return <Admin onBack={() => navigate('dashboard')} />
  return (
    <Dashboard
      onAdmin={() => navigate('admin')}
      initialDatamart={route.page === 'datamart' ? route.nom : null}
      initialTimeline={route.page === 'timeline'}
      onNavigate={navigate}
    />
  )
}
