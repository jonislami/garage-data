// "Kërko çmimin" is an internal tool of Sonic Garage only: other garages do not see it.
// This only hides the page. The data itself is protected in the database (row level security):
// every garage can read its own invoices and nothing else.
const PRICE_SEARCH_WORKSHOPS = ['3f2e2363-f267-4a3a-bdd7-126833efe6d9'];

export function canSearchPrices() {
  return PRICE_SEARCH_WORKSHOPS.includes(localStorage.getItem('sonic_workshop_id'));
}
