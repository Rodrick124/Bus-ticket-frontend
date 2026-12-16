import { combineReducers, configureStore, type UnknownAction } from '@reduxjs/toolkit';
import { useDispatch, useSelector } from 'react-redux';
import { authReducer } from './slices/authSlice.ts';
import { bookingReducer } from './slices/bookingSlice.ts';

// Server data stays in the pages that load it (see hooks.js). The store holds only what several
// pages share: who is signed in, and what they are part-way through booking.
const appReducer = combineReducers({
  auth: authReducer,
  booking: bookingReducer,
});

export const signedOut = { type: 'app/signedOut' } as const;

/** Signing out clears everything that belongs to the user. */
const rootReducer = (state: ReturnType<typeof appReducer> | undefined, action: UnknownAction) =>
  appReducer(action.type === signedOut.type ? undefined : state, action);

export function makeStore() {
  return configureStore({ reducer: rootReducer });
}

export const store = makeStore();

export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore['getState']>;
export type AppDispatch = AppStore['dispatch'];

export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
