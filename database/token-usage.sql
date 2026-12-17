USE [CMS]
GO
/*
  Claude Code token usage reports (spec/token-usage/TokenUsage.md, issue #26).
    AppUserApiKey    - personal API keys; only the SHA-256 hash of a key is stored.
    ModelPrice       - list prices in USD per million tokens, by model and effective date.
    TokenUsage       - one row per Claude Code session + Taipei date + model + agent type; a new report for a
                       session replaces that session's rows.
    vTokenUsageDaily - TokenUsage summed per user + date + project + model + agent type.
  Agent types (issue #28): 'main' for the main conversation, otherwise the subagent's type (Explore, ...).
  A database created before #28 is upgraded in place: AgentType is added with default 'main' (existing rows
  become 'main'), the session unique index gains AgentType, and IX_TokenUsage_DateUser is rebuilt to include it.
  Safe to run more than once: objects are created only when missing, seed prices only when their
  (Model, EffectiveFrom) row is missing, and the view is CREATE OR ALTER.
  Times are UTC (datetime); UsageDate is the Taipei (UTC+8) date.
*/
SET ANSI_NULLS ON
GO
SET QUOTED_IDENTIFIER ON
GO

IF OBJECT_ID(N'[dbo].[AppUserApiKey]', N'U') IS NULL
CREATE TABLE [dbo].[AppUserApiKey](
	[pkid] [int] IDENTITY(1,1) NOT NULL,
	[UserId] [nvarchar](200) NOT NULL,
	[Name] [nvarchar](100) NOT NULL,
	[KeyHash] [char](64) NOT NULL,
	[KeyPrefix] [varchar](12) NOT NULL,
	[CreatedAt] [datetime] NOT NULL,
	[LastUsedAt] [datetime] NULL,
	[RevokedAt] [datetime] NULL,
 CONSTRAINT [PK_AppUserApiKey] PRIMARY KEY CLUSTERED ([pkid] ASC),
 CONSTRAINT [FK_AppUserApiKey_AppUser] FOREIGN KEY ([UserId]) REFERENCES [dbo].[AppUser] ([UserId])
) ON [PRIMARY]
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_AppUserApiKey_KeyHash' AND object_id = OBJECT_ID(N'[dbo].[AppUserApiKey]'))
CREATE UNIQUE NONCLUSTERED INDEX [IX_AppUserApiKey_KeyHash] ON [dbo].[AppUserApiKey] ([KeyHash] ASC)
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_AppUserApiKey_UserId' AND object_id = OBJECT_ID(N'[dbo].[AppUserApiKey]'))
CREATE NONCLUSTERED INDEX [IX_AppUserApiKey_UserId] ON [dbo].[AppUserApiKey] ([UserId] ASC)
GO

IF OBJECT_ID(N'[dbo].[ModelPrice]', N'U') IS NULL
CREATE TABLE [dbo].[ModelPrice](
	[pkid] [int] IDENTITY(1,1) NOT NULL,
	[Model] [varchar](100) NOT NULL,
	[EffectiveFrom] [date] NOT NULL,
	[InputPrice] [decimal](12, 4) NOT NULL,
	[CacheWrite5mPrice] [decimal](12, 4) NOT NULL,
	[CacheWrite1hPrice] [decimal](12, 4) NOT NULL,
	[CacheReadPrice] [decimal](12, 4) NOT NULL,
	[OutputPrice] [decimal](12, 4) NOT NULL,
 CONSTRAINT [PK_ModelPrice] PRIMARY KEY CLUSTERED ([pkid] ASC)
) ON [PRIMARY]
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_ModelPrice_ModelEffectiveFrom' AND object_id = OBJECT_ID(N'[dbo].[ModelPrice]'))
CREATE UNIQUE NONCLUSTERED INDEX [IX_ModelPrice_ModelEffectiveFrom] ON [dbo].[ModelPrice] ([Model] ASC, [EffectiveFrom] ASC)
GO

IF OBJECT_ID(N'[dbo].[TokenUsage]', N'U') IS NULL
CREATE TABLE [dbo].[TokenUsage](
	[pkid] [int] IDENTITY(1,1) NOT NULL,
	[SessionId] [varchar](64) NOT NULL,
	[UsageDate] [date] NOT NULL,
	[Model] [varchar](100) NOT NULL,
	[AgentType] [nvarchar](100) NOT NULL CONSTRAINT [DF_TokenUsage_AgentType] DEFAULT (N'main'),
	[UserId] [nvarchar](200) NOT NULL,
	[Project] [nvarchar](200) NOT NULL,
	[InputTokens] [bigint] NOT NULL,
	[CacheWrite5mTokens] [bigint] NOT NULL,
	[CacheWrite1hTokens] [bigint] NOT NULL,
	[CacheReadTokens] [bigint] NOT NULL,
	[OutputTokens] [bigint] NOT NULL,
	[CostUsd] [decimal](18, 6) NOT NULL,
	[ReportedAt] [datetime] NOT NULL,
 CONSTRAINT [PK_TokenUsage] PRIMARY KEY CLUSTERED ([pkid] ASC),
 CONSTRAINT [FK_TokenUsage_AppUser] FOREIGN KEY ([UserId]) REFERENCES [dbo].[AppUser] ([UserId])
) ON [PRIMARY]
GO

-- Upgrade from before #28: add AgentType; existing rows become 'main'.
IF COL_LENGTH(N'[dbo].[TokenUsage]', N'AgentType') IS NULL
ALTER TABLE [dbo].[TokenUsage] ADD [AgentType] [nvarchar](100) NOT NULL
	CONSTRAINT [DF_TokenUsage_AgentType] DEFAULT (N'main') WITH VALUES
GO

IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_TokenUsage_SessionDateModel' AND object_id = OBJECT_ID(N'[dbo].[TokenUsage]'))
DROP INDEX [IX_TokenUsage_SessionDateModel] ON [dbo].[TokenUsage]
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_TokenUsage_SessionDateModelAgent' AND object_id = OBJECT_ID(N'[dbo].[TokenUsage]'))
CREATE UNIQUE NONCLUSTERED INDEX [IX_TokenUsage_SessionDateModelAgent] ON [dbo].[TokenUsage]
	([SessionId] ASC, [UsageDate] ASC, [Model] ASC, [AgentType] ASC)
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_TokenUsage_DateUser' AND object_id = OBJECT_ID(N'[dbo].[TokenUsage]'))
CREATE NONCLUSTERED INDEX [IX_TokenUsage_DateUser] ON [dbo].[TokenUsage] ([UsageDate] ASC, [UserId] ASC)
	INCLUDE ([Project], [Model], [AgentType], [InputTokens], [CacheWrite5mTokens], [CacheWrite1hTokens], [CacheReadTokens], [OutputTokens], [CostUsd])
ELSE IF NOT EXISTS (
	SELECT 1 FROM sys.index_columns ic
	JOIN sys.indexes i ON i.object_id = ic.object_id AND i.index_id = ic.index_id
	WHERE i.name = N'IX_TokenUsage_DateUser' AND i.object_id = OBJECT_ID(N'[dbo].[TokenUsage]')
	  AND ic.column_id = COLUMNPROPERTY(OBJECT_ID(N'[dbo].[TokenUsage]'), N'AgentType', 'ColumnId'))
CREATE NONCLUSTERED INDEX [IX_TokenUsage_DateUser] ON [dbo].[TokenUsage] ([UsageDate] ASC, [UserId] ASC)
	INCLUDE ([Project], [Model], [AgentType], [InputTokens], [CacheWrite5mTokens], [CacheWrite1hTokens], [CacheReadTokens], [OutputTokens], [CostUsd])
	WITH (DROP_EXISTING = ON)
GO

CREATE OR ALTER VIEW [dbo].[vTokenUsageDaily]
AS
SELECT UserId, UsageDate, Project, Model, AgentType,
       SUM(InputTokens)        AS InputTokens,
       SUM(CacheWrite5mTokens) AS CacheWrite5mTokens,
       SUM(CacheWrite1hTokens) AS CacheWrite1hTokens,
       SUM(CacheReadTokens)    AS CacheReadTokens,
       SUM(OutputTokens)       AS OutputTokens,
       SUM(CostUsd)            AS CostUsd
FROM [dbo].[TokenUsage]
GROUP BY UserId, UsageDate, Project, Model, AgentType
GO

/* ---------- Seed: list prices (USD per million tokens) from https://platform.claude.com/docs/en/about-claude/pricing ----------
   Fast mode is reported as "<model>-fast": the published fast input / output prices, with the model's usual cache
   multipliers (5m write 1.25x, 1h write 2x, cache read as for the standard model) applied on top. */
INSERT INTO [dbo].[ModelPrice] (Model, EffectiveFrom, InputPrice, CacheWrite5mPrice, CacheWrite1hPrice, CacheReadPrice, OutputPrice)
SELECT v.Model, v.EffectiveFrom, v.InputPrice, v.CacheWrite5mPrice, v.CacheWrite1hPrice, v.CacheReadPrice, v.OutputPrice
FROM (VALUES
	('claude-fable-5-2',      CAST('2026-01-01' AS date),  8.0000, 10.0000, 16.0000, 0.2000, 40.0000),
	('claude-fable-5-2-fast', CAST('2026-01-01' AS date), 16.0000, 20.0000, 32.0000, 0.4000, 80.0000),
	('claude-fable-5-1',      CAST('2026-01-01' AS date), 10.0000, 12.5000, 20.0000, 0.2500, 50.0000),
	('claude-fable-5',        CAST('2026-01-01' AS date), 10.0000, 12.5000, 20.0000, 1.0000, 50.0000),
	('claude-opus-5-5',       CAST('2026-01-01' AS date),  4.0000,  5.0000,  8.0000, 0.2000, 20.0000),
	('claude-opus-5-5-fast',  CAST('2026-01-01' AS date),  8.0000, 10.0000, 16.0000, 0.4000, 40.0000),
	('claude-opus-5',         CAST('2026-01-01' AS date),  5.0000,  6.2500, 10.0000, 0.5000, 25.0000),
	('claude-opus-5-fast',    CAST('2026-01-01' AS date), 10.0000, 12.5000, 20.0000, 1.0000, 50.0000),
	('claude-opus-4-8',       CAST('2026-01-01' AS date),  5.0000,  6.2500, 10.0000, 0.5000, 25.0000),
	('claude-opus-4-7',       CAST('2026-01-01' AS date),  5.0000,  6.2500, 10.0000, 0.5000, 25.0000),
	('claude-opus-4-6',       CAST('2026-01-01' AS date),  5.0000,  6.2500, 10.0000, 0.5000, 25.0000),
	('claude-opus-4-5',       CAST('2026-01-01' AS date),  5.0000,  6.2500, 10.0000, 0.5000, 25.0000),
	('claude-sonnet-5-5',     CAST('2026-01-01' AS date),  2.0000,  2.5000,  4.0000, 0.1000, 10.0000),
	('claude-sonnet-5',       CAST('2026-01-01' AS date),  2.0000,  2.5000,  4.0000, 0.2000, 10.0000),
	('claude-sonnet-4-6',     CAST('2026-01-01' AS date),  3.0000,  3.7500,  6.0000, 0.3000, 15.0000),
	('claude-haiku-5-5',      CAST('2026-01-01' AS date),  0.1000,  0.1250,  0.2000, 0.0100,  0.5000),
	('claude-haiku-4-5',      CAST('2026-01-01' AS date),  1.0000,  1.2500,  2.0000, 0.1000,  5.0000)
) AS v (Model, EffectiveFrom, InputPrice, CacheWrite5mPrice, CacheWrite1hPrice, CacheReadPrice, OutputPrice)
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[ModelPrice] p WHERE p.Model = v.Model AND p.EffectiveFrom = v.EffectiveFrom)
GO
