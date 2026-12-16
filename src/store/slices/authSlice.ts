import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { api } from '../../api/index.js';
import type { RequestError } from '../../api/error.ts';
import type { User } from '../../types/domain.ts';

/** What the store keeps of an error: plain data, so it can be stored and compared. */
export interface StoredError {
  code?: string;
  message: string;
}

export const toStoredError = (error: RequestError): StoredError => ({
  ...(error.code && { code: error.code }),
  message: error.message,
});

export interface AuthState {
  /** `undefined` until the first check finishes, and `null` when signed out. */
  user: User | null | undefined;
  /** Set when the first check fails to connect. */
  error: StoredError | null;
  /** Goes up whenever the user changes, so a slow session check cannot undo a newer sign-in. */
  version: number;
}

const initialState: AuthState = { user: undefined, error: null, version: 0 };

/** Ask the API who is signed in. Ignored if someone signs in or out before it finishes. */
export const checkSession = createAsyncThunk<void, void, { state: { auth: AuthState } }>(
  'auth/checkSession',
  async (_, { dispatch, getState }) => {
    const started = getState().auth.version;
    const isLatest = () => getState().auth.version === started;
    try {
      const user = (await api.me()) as User | null;
      if (isLatest()) dispatch(userChanged(user));
    } catch (error) {
      if (!isLatest()) return;
      const { code } = error as RequestError;
      if (code === 'UNAUTHENTICATED') dispatch(userChanged(null));
      else dispatch(sessionCheckFailed(toStoredError(error as RequestError)));
    }
  },
);

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    userChanged(state, { payload }: PayloadAction<User | null>) {
      state.user = payload;
      state.error = null;
      state.version += 1;
    },
    /** A failed check doesn't mean the user is signed out, so keep what is already known. */
    sessionCheckFailed(state, { payload }: PayloadAction<StoredError>) {
      if (state.user === undefined) state.error = payload;
    },
    sessionCheckRetried(state) {
      state.user = undefined;
      state.error = null;
    },
  },
});

export const { userChanged, sessionCheckFailed, sessionCheckRetried } = authSlice.actions;
export const authReducer = authSlice.reducer;
