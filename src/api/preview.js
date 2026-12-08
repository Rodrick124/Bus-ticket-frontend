// Lets reviewers and browser tests see what happens when a request fails.
//
// In the browser console, list the API functions that should fail:
//   localStorage['transpohub.preview.fail'] = 'getBooking,me'
// Add ":after" to lose the response after the change has been saved:
//   localStorage['transpohub.preview.fail'] = 'createBooking:after'
// To stop:
//   localStorage.removeItem('transpohub.preview.fail')
const KEY = 'transpohub.preview.fail';

const shouldFail = (name) => (localStorage.getItem(KEY) ?? '').split(',').includes(name);

// Like a real connection error, this has no `code`.
const connectionError = () => new TypeError('Simulated connection failure');

export function withFailures(api) {
  return Object.fromEntries(Object.entries(api).map(([name, request]) => [
    name,
    async (...args) => {
      if (shouldFail(name)) throw connectionError();
      const response = await request(...args);
      if (shouldFail(`${name}:after`)) throw connectionError();
      return response;
    },
  ]));
}
