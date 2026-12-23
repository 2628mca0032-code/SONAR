// Use an institution-hosted OSRM instance here when deploying at scale.
// Only published stop coordinates are routed. Device GPS stays out of the query.
window.SONAR_ROUTER = 'https://router.project-osrm.org';
try { if (localStorage.getItem('sonar:theme')==='dark') document.documentElement.dataset.theme='dark'; } catch {}
