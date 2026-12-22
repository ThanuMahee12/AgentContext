import { createSlice, type PayloadAction } from '@reduxjs/toolkit'

/** The session archive's filters and view choices.
 *
 *  In the store rather than in `Admin`'s component state because they should
 *  outlive the page: open the review queue, come back, and the archive is still
 *  narrowed to the project and week you were looking at. Local state reset all
 *  of it on every visit.
 *
 *  The selected session is NOT here - it is the `?session=` URL parameter, so a
 *  session can be linked to and the back button closes it.
 */
export type Facet = 'projects' | 'providers' | 'users'

interface ArchiveState {
  query: string
  from?: string
  to?: string
  projects: string[]
  providers: string[]
  users: string[]
  /** The activity chart: flat bars, or the three.js field from Catchup. */
  chart: '2d' | '3d'
}

const initialState: ArchiveState = {
  query: '',
  projects: [],
  providers: [],
  users: [],
  chart: '2d',
}

const archiveSlice = createSlice({
  name: 'archive',
  initialState,
  reducers: {
    setArchiveQuery(state, action: PayloadAction<string>) {
      state.query = action.payload
    },
    setRange(state, action: PayloadAction<{ from?: string; to?: string }>) {
      state.from = action.payload.from
      state.to = action.payload.to
    },
    setFacet(state, action: PayloadAction<{ facet: Facet; values: string[] }>) {
      state[action.payload.facet] = action.payload.values
    },
    removeFacetValue(state, action: PayloadAction<{ facet: Facet; value: string }>) {
      const { facet, value } = action.payload
      state[facet] = state[facet].filter((v) => v !== value)
    },
    clearArchiveFilters(state) {
      return { ...initialState, chart: state.chart }
    },
    setChart(state, action: PayloadAction<'2d' | '3d'>) {
      state.chart = action.payload
    },
  },
})

export const {
  setArchiveQuery,
  setRange,
  setFacet,
  removeFacetValue,
  clearArchiveFilters,
  setChart,
} = archiveSlice.actions
export default archiveSlice.reducer
