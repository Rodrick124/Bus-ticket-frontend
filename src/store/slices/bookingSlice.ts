import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { Contact } from '../../types/domain.ts';
import { userChanged } from './authSlice.ts';

export interface BookingState {
  /** Kept in memory only, so contact details survive going back to choose another seat. */
  contactDraft: Contact | null;
  /** The email of the user the draft belongs to. */
  draftOwner: string | null;
}

const initialState: BookingState = { contactDraft: null, draftOwner: null };

const bookingSlice = createSlice({
  name: 'booking',
  initialState,
  reducers: {
    contactDraftChanged(state, { payload }: PayloadAction<Contact | null>) {
      state.contactDraft = payload;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(userChanged, (state, { payload: user }) => {
      if (!user) return;
      // Never show one person's contact details to another.
      if (state.draftOwner && state.draftOwner !== user.email) state.contactDraft = null;
      state.draftOwner = user.email;
    });
  },
});

export const { contactDraftChanged } = bookingSlice.actions;
export const bookingReducer = bookingSlice.reducer;
