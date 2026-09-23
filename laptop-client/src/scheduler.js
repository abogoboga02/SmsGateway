export class CampaignScheduler {
  constructor({ database, campaignService, intervalMs = 5_000, onError = () => {} }) {
    this.database = database;
    this.campaignService = campaignService;
    this.intervalMs = intervalMs;
    this.onError = onError;
    this.timer = null;
    this.running = false;
  }

  start() {
    if (this.timer) return;
    const startupTime = new Date().toISOString();
    this.database.markOverdueScheduledMissed(startupTime);
    this.database.cleanup();
    this.timer = setInterval(() => void this.tick(), this.intervalMs);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const now = new Date().toISOString();
      for (const campaign of this.database.listDueCampaigns(now)) {
        try {
          await this.campaignService.submit(campaign.id);
        } catch (error) {
          this.onError(error, campaign.id);
        }
      }
      for (const campaign of this.database.listActiveGatewayCampaigns()) {
        try {
          await this.campaignService.sync(campaign.id);
        } catch (error) {
          this.onError(error, campaign.id);
        }
      }
      this.database.cleanup();
    } finally {
      this.running = false;
    }
  }
}
