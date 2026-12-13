export interface Env {
  // vars
  X402_NETWORK: string; // CAIP-2, e.g. eip155:8453 (Base) or eip155:84532 (Base Sepolia)
  X402_ASSET: string; // USDC contract address on that network
  X402_ASSET_NAME: string; // EIP-712 domain name of the token ("USD Coin" on Base mainnet, "USDC" on Base Sepolia)
  X402_ASSET_VERSION: string; // EIP-712 domain version ("2" for USDC)
  X402_EXTRA_NETWORKS?: string; // extra CAIP-2 networks also accepted, e.g. "eip155:137,eip155:42161" (see EXTRA_USDC)
  X402_FACILITATOR_URL: string;
  PUBLIC_BASE_URL: string;
  FREE_TRIAL_CALLS_PER_DAY: string;
  PAYER_DAILY_SPEND_CAP_USD: string;
  SEC_USER_AGENT: string;
  // secrets
  X402_PAY_TO: string;
  X402_FACILITATOR_AUTH?: string;
  CDP_API_KEY_ID?: string; // Coinbase CDP facilitator (mainnet). API key, not a wallet key.
  CDP_API_KEY_SECRET?: string;
  // Card and PayPal prepaid credit (optional; top-ups stay off until both are set)
  PAYPAL_CLIENT_ID?: string;
  PAYPAL_CLIENT_SECRET?: string;
  PAYPAL_ENV?: string; // "live" or "sandbox" (default sandbox)
  // bindings
  LEDGER: KVNamespace;
  CREDITS: DurableObjectNamespace; // CreditLedger: prepaid card/PayPal balances, one object per key
  USAGE?: AnalyticsEngineDataset;
  RL_IP?: RateLimit;
}
