const appToast = require('../../../../utils/appToast');
const localeCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/venue/pages/myVenueBookings/myVenueBookings');
const venueDetailCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/venue/components/venueBookingDetail/venueBookingDetail');
const { callFunction, createResultError, getErrorText, showShortToast } = require('../../../../utils/api');
const eventBus = require('../../../../utils/eventBus');
const orgSession = require('../../../../utils/orgSession');
const feedback = require('../../../../locales/zh-CN/requestFeedback');
const { prepareVenueBookingDetail, validBookingRows } = require('../../utils/venueBookingDetail');
const { parseAbsoluteTime } = require('../../../../utils/dateTime');

const { navigateToTrustedRoute } = require('../../../../utils/trustedNavigation');

const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');
const MAX_TIMER_DELAY = 2147483000;

function decorateBooking(rawBooking) {
  const detail = prepareVenueBookingDetail(Object.assign({}, rawBooking || {}, { displayStatus: '' }));
  detail._canCancel = detail.canCancel !== false && (detail.displayStatus === 'pending' || detail.displayStatus === 'approved');
  detail._canEnd = detail.canEnd !== false && detail.displayStatus === 'inUse';
  return detail;
}

function getNextStatusBoundary(bookings, now) {
  let nextBoundary = null;
  (bookings || []).forEach(function(booking) {
    if (!booking || booking.status !== 'approved') return;
    const start = parseAbsoluteTime(booking.fullTimeStart || booking.timeStart);
    const end = parseAbsoluteTime(booking.fullTimeEnd || booking.timeEnd);
    [start, end].forEach(function(boundary) {
      if (boundary !== null && boundary > now && (nextBoundary === null || boundary < nextBoundary)) {
        nextBoundary = boundary;
      }
    });
  });
  return nextBoundary;
}

Page({
  // 顶栏高度：顶栏自绘后 100vh 是整屏高度，横竖屏切换要重算页面容器的补偿高度。
  applyNavigationBarMetrics() {
    this.setData({ navTopPx: getNavigationBarMetrics().totalHeight });
  },

  onResize() {
    this.applyNavigationBarMetrics();
  },

  onLoad(options) {
    const query = options || {};
    this._pendingBookingId = String(query.bookingId || query.id || '').trim();
    this._notificationBookingId = this._pendingBookingId;
    this.applyNavigationBarMetrics();
  },
  data: {
    navigationTitle: localeCopy.navigationTitle,
    navTopPx: 0,
    localeCopy,
    borrowerLabel: venueDetailCopy.copy_ce30bda5a2,
    retryAction: feedback.retryAction,
    errorText: '',
    bookingsLoaded: false,
    bookings: [],
    loading: false,
    actionPending: false,
    bookingDetailVisible: false,
    bookingDetail: null
  },

  onShow() {
    this._isPageVisible = true;
    const organizationState = orgSession.consume(this);
    if (organizationState.changed) {
      orgSession.invalidateRequests(this);
      this._clearStatusRefreshTimer();
      this.setData({ bookings: [], loading: false, errorText: '', bookingsLoaded: false, bookingDetailVisible: false, bookingDetail: null });
    }
    this.loadBookings();
    if (!this._boundVenueChanged) {
      this._boundVenueChanged = this.loadBookings.bind(this);
      eventBus.on('venue:changed', this._boundVenueChanged);
    }
  },

  onHide() {
    this._isPageVisible = false;
    this._bookingAction = null;
    orgSession.invalidateRequests(this);
    if (this.data.loading || this.data.actionPending) this.setData({ loading: false, actionPending: false });
    this._clearStatusRefreshTimer();
    if (this._boundVenueChanged) {
      eventBus.off('venue:changed', this._boundVenueChanged);
      this._boundVenueChanged = null;
    }
  },

  onUnload() {
    this._isPageVisible = false;
    this._bookingAction = null;
    orgSession.invalidateRequests(this);
    this._clearStatusRefreshTimer();
    if (this._boundVenueChanged) {
      eventBus.off('venue:changed', this._boundVenueChanged);
      this._boundVenueChanged = null;
    }
  },

  async loadBookings() {
    const request = orgSession.beginRequest(this, 'myVenueBookings');
    this.setData({ loading: true, errorText: '' });
    try {
      const res = await callFunction({ name: 'listMyVenueBookings', data: {} });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (res && res.status === 'success' && validBookingRows(res.bookings)) {
        const bookings = res.bookings.map(decorateBooking);
        const openedDetailId = this.data.bookingDetailVisible && this.data.bookingDetail
          ? this.data.bookingDetail.id
          : '';
        const refreshedDetail = openedDetailId
          ? bookings.find(function(item) { return item.id === openedDetailId; }) || null
          : null;
        this.setData({
          bookings,
          bookingsLoaded: true,
          bookingDetail: openedDetailId ? refreshedDetail : this.data.bookingDetail,
          bookingDetailVisible: openedDetailId ? Boolean(refreshedDetail) : this.data.bookingDetailVisible
        }, () => {
          if (!orgSession.isRequestCurrent(this, request)) return;
          this._scheduleStatusRefresh();
          this._openPendingBooking(bookings);
        });
      } else {
        this.showBookingsError(res);
      }
    } catch (e) {
      if (orgSession.isRequestCurrent(this, request)) this.showBookingsError(e);
    } finally {
      if (orgSession.isRequestCurrent(this, request)) this.setData({ loading: false });
    }
  },

  showBookingsError(error) {
    const errorText = getErrorText(error, localeCopy.copy_e52119b17e);
    this._clearStatusRefreshTimer();
    this.setData({
      errorText: errorText || localeCopy.copy_e52119b17e,
      bookingsLoaded: false,
      bookings: [],
      bookingDetailVisible: false,
      bookingDetail: null
    });
    if (errorText) showShortToast(errorText);
  },

  _clearStatusRefreshTimer() {
    if (!this._statusRefreshTimer) return;
    clearTimeout(this._statusRefreshTimer);
    this._statusRefreshTimer = null;
  },

  _scheduleStatusRefresh() {
    this._clearStatusRefreshTimer();
    if (!this._isPageVisible) return;
    const now = Date.now();
    const nextBoundary = getNextStatusBoundary(this.data.bookings, now);
    if (nextBoundary === null) return;
    const delay = Math.min(Math.max(1, nextBoundary - now + 20), MAX_TIMER_DELAY);
    this._statusRefreshTimer = setTimeout(() => {
      this._statusRefreshTimer = null;
      const bookings = (this.data.bookings || []).map(decorateBooking);
      const detailId = this.data.bookingDetail && this.data.bookingDetail.id;
      const bookingDetail = detailId
        ? bookings.find(function(item) { return item.id === detailId; }) || this.data.bookingDetail
        : this.data.bookingDetail;
      this.setData({ bookings, bookingDetail }, this._scheduleStatusRefresh.bind(this));
    }, delay);
  },

  _openPendingBooking(bookings) {
    if (!this._isPageVisible) return;
    const bookingId = this._pendingBookingId;
    if (!bookingId) {
      if (!this._notificationBookingId) this._signalBookingOpened();
      return;
    }
    this._pendingBookingId = '';
    const booking = (bookings || []).find(function(item) { return item.id === bookingId; });
    if (!booking) {
      showShortToast(localeCopy.bookingNotFound);
      return;
    }
    this._showBookingDetail(booking, () => {
      const detail = this.data.bookingDetail;
      if (this.data.bookingDetailVisible && detail && detail.id === bookingId) this._signalBookingOpened();
    });
  },

  _signalBookingOpened() {
    if (!this._isPageVisible || this._bookingOpened || typeof this.getOpenerEventChannel !== 'function') return;
    const channel = this.getOpenerEventChannel();
    if (channel && typeof channel.emit === 'function') {
      this._bookingOpened = true;
      channel.emit('venueBookingOpened', this._notificationBookingId || '');
    }
  },

  _showBookingDetail(booking, done) {
    if (!booking) return;
    this.setData({ bookingDetailVisible: true, bookingDetail: decorateBooking(booking) }, done);
  },

  openBookingDetail(e) {
    const id = String(e.currentTarget.dataset.id || '');
    const booking = this.data.bookings.find(function(item) { return item.id === id; });
    this._showBookingDetail(booking);
  },

  closeBookingDetail() {
    this.setData({ bookingDetailVisible: false, bookingDetail: null });
  },

  async cancelBooking(e) {
    const id = e.currentTarget.dataset.id;
    const current = this.data.bookings.find(function(item) { return item.id === id; });
    if (!current) {
      showShortToast(localeCopy.bookingNotFound);
      return;
    }
    const booking = decorateBooking(current);
    if (!booking._canCancel) {
      showShortToast(booking.displayStatus === 'inUse' ? localeCopy.cancelInUse : localeCopy.cancelUnavailable);
      this._scheduleStatusRefresh();
      return;
    }
    return this._changeBooking(current, 'cancel');
  },

  async endBooking(e) {
    const id = e.currentTarget.dataset.id;
    const current = this.data.bookings.find(function(item) { return item.id === id; });
    if (!current) {
      showShortToast(localeCopy.bookingNotFound);
      return;
    }
    const booking = decorateBooking(current);
    if (!booking._canEnd) {
      showShortToast(localeCopy.endUnavailable);
      this._scheduleStatusRefresh();
      return;
    }
    return this._changeBooking(current, 'end');
  },

  async _changeBooking(booking, reason) {
    if (!this._isPageVisible || this._bookingAction) return;
    const id = booking.id;
    const cancel = reason === 'cancel';
    const failure = cancel ? localeCopy.copy_301f0250ef : localeCopy.operationFailed;
    const request = orgSession.beginRequest(this, 'myVenueBookingAction');
    const current = () => this._isPageVisible && this._bookingAction === request && orgSession.isRequestCurrent(this, request);
    this._bookingAction = request;
    try {
      const answer = await appToast.showModal({
        title: cancel ? localeCopy.copy_10bd4c9a19 : localeCopy.confirmEndTitle,
        content: cancel ? localeCopy.copy_589d645596 : localeCopy.confirmEndContent
      });
      if (!answer.confirm || !current()) return;
      const latest = this.data.bookings.find(row => row.id === id);
      if (this.data.loading || latest !== booking || !decorateBooking(latest)[cancel ? '_canCancel' : '_canEnd']) {
        return showShortToast(feedback.referenceChanged);
      }
      this.setData({ actionPending: true });
      const result = cancel
        ? await callFunction({ name: 'cancelVenueBooking', data: { id } })
        : await callFunction({ name: 'endVenueBooking', data: { id } });
      if (!current()) return;
      if (!result || result.status !== 'success') {
        if (!result || !result.silent) showShortToast(getErrorText(createResultError(result, failure)));
        return;
      }
      // 本页已订阅此事件，由订阅者统一回读，避免同次操作重复发起请求。
      eventBus.emit('venue:changed', { reason, bookingId: id });
      eventBus.emit('approval:done');
    } catch (error) {
      if (current()) showShortToast(getErrorText(error, failure));
    } finally {
      if (this._bookingAction === request) {
        this._bookingAction = null;
        if (this.data.actionPending) this.setData({ actionPending: false });
      }
    }
  },

  goVenueBooking() {
    navigateToTrustedRoute('/subpackages/venue/pages/venueBooking/venueBooking');
  },

  noop() {}
});
