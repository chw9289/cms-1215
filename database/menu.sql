USE [CMS]
GO
/*
  Dynamic sidebar menu: menu groups, menu items, and which AppRoles may see each item (menu grants).
  Safe to run more than once:
    - tables and constraints are created only when missing;
    - the initial seed (groups, items, grants) runs only while MenuGroup is empty, so re-running never
      re-grants items an Admin has since taken away;
    - later menu items are added below the seed with IF NOT EXISTS on Route, and get no grants
      (Admin sees them through the built-in bypass until an Admin grants them on Menu authorization).
  Menu grants are UI authorization (sidebar + Angular route guard), not API authorization.
*/
SET ANSI_NULLS ON
GO
SET QUOTED_IDENTIFIER ON
GO

IF OBJECT_ID(N'[dbo].[MenuGroup]', N'U') IS NULL
CREATE TABLE [dbo].[MenuGroup](
	[pkid] [int] IDENTITY(1,1) NOT NULL,
	[LabelZh] [nvarchar](100) NOT NULL,
	[LabelEn] [nvarchar](100) NOT NULL,
	[Icon] [nvarchar](100) NULL,
	[DisplayOrder] [int] NOT NULL,
	[IsActive] [bit] NOT NULL CONSTRAINT [DF_MenuGroup_IsActive] DEFAULT ((1)),
 CONSTRAINT [PK_MenuGroup] PRIMARY KEY CLUSTERED ([pkid] ASC)
) ON [PRIMARY]
GO

IF OBJECT_ID(N'[dbo].[MenuItem]', N'U') IS NULL
CREATE TABLE [dbo].[MenuItem](
	[pkid] [int] IDENTITY(1,1) NOT NULL,
	[MenuGroup_pkid] [int] NOT NULL,
	[LabelZh] [nvarchar](100) NOT NULL,
	[LabelEn] [nvarchar](100) NOT NULL,
	[Route] [nvarchar](200) NOT NULL,
	[Icon] [nvarchar](100) NULL,
	[DisplayOrder] [int] NOT NULL,
	[IsActive] [bit] NOT NULL CONSTRAINT [DF_MenuItem_IsActive] DEFAULT ((1)),
 CONSTRAINT [PK_MenuItem] PRIMARY KEY CLUSTERED ([pkid] ASC),
 -- No cascade: a group that still has items cannot be deleted.
 CONSTRAINT [FK_MenuItem_MenuGroup] FOREIGN KEY ([MenuGroup_pkid]) REFERENCES [dbo].[MenuGroup] ([pkid])
) ON [PRIMARY]
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_MenuItem_Route' AND object_id = OBJECT_ID(N'[dbo].[MenuItem]'))
CREATE UNIQUE NONCLUSTERED INDEX [IX_MenuItem_Route] ON [dbo].[MenuItem] ([Route] ASC)
GO

IF OBJECT_ID(N'[dbo].[AppRoleMenuItem]', N'U') IS NULL
CREATE TABLE [dbo].[AppRoleMenuItem](
	[RoleId] [nvarchar](200) NOT NULL,
	[MenuItem_pkid] [int] NOT NULL,
 CONSTRAINT [PK_AppRoleMenuItem] PRIMARY KEY CLUSTERED ([RoleId] ASC, [MenuItem_pkid] ASC),
 -- Grants are join rows: they go with their role or item.
 CONSTRAINT [FK_AppRoleMenuItem_AppRole] FOREIGN KEY ([RoleId]) REFERENCES [dbo].[AppRole] ([RoleId]) ON DELETE CASCADE,
 CONSTRAINT [FK_AppRoleMenuItem_MenuItem] FOREIGN KEY ([MenuItem_pkid]) REFERENCES [dbo].[MenuItem] ([pkid]) ON DELETE CASCADE
) ON [PRIMARY]
GO

/* ---------- Initial seed: the menu as it was hard-coded in the Angular app ---------- */
IF NOT EXISTS (SELECT 1 FROM [dbo].[MenuGroup])
BEGIN
	SET XACT_ABORT ON;
	BEGIN TRANSACTION;

	DECLARE @home int, @admin int, @course int;

	INSERT INTO [dbo].[MenuGroup] (LabelZh, LabelEn, Icon, DisplayOrder) VALUES (N'首頁', N'Home', N'pi pi-home', 1);
	SET @home = SCOPE_IDENTITY();
	INSERT INTO [dbo].[MenuGroup] (LabelZh, LabelEn, Icon, DisplayOrder) VALUES (N'系統管理', N'Admin', N'pi pi-shield', 2);
	SET @admin = SCOPE_IDENTITY();
	INSERT INTO [dbo].[MenuGroup] (LabelZh, LabelEn, Icon, DisplayOrder) VALUES (N'課程管理', N'Course', N'pi pi-book', 3);
	SET @course = SCOPE_IDENTITY();

	INSERT INTO [dbo].[MenuItem] (MenuGroup_pkid, LabelZh, LabelEn, Route, Icon, DisplayOrder) VALUES
		(@home,   N'上稿作業', N'FeaturedPromoItem', N'/featured-promo-items', N'pi pi-megaphone',      1),
		(@admin,  N'角色',     N'AppRole',           N'/app-roles',            N'pi pi-id-card',        1),
		(@admin,  N'使用者',   N'AppUser',           N'/app-users',            N'pi pi-user',           2),
		(@admin,  N'發布狀態', N'PublishStatus',     N'/publish-statuses',     N'pi pi-flag',           3),
		(@course, N'課程',     N'Course',            N'/courses',              N'pi pi-graduation-cap', 1),
		(@course, N'合作廠商', N'Partner',           N'/partners',             N'pi pi-building',       2),
		(@course, N'課程群組', N'Course Group',      N'/course-groups',        N'pi pi-sitemap',        3);

	-- 首頁 and 課程管理 were shown to every signed-in user: grant them to every role except Admin
	-- (Admin sees everything anyway). 系統管理 items get no grants: Admin-only, as before.
	INSERT INTO [dbo].[AppRoleMenuItem] (RoleId, MenuItem_pkid)
	SELECT r.RoleId, i.pkid
	FROM [dbo].[AppRole] r
	CROSS JOIN [dbo].[MenuItem] i
	WHERE r.RoleId <> N'Admin' AND i.MenuGroup_pkid IN (@home, @course);

	COMMIT TRANSACTION;
END
GO

/* ---------- Menu items added after the initial seed (no grants) ---------- */

-- 選單管理 Menu editor (Admin only: the page and its API require the Admin role whatever the grants say).
IF NOT EXISTS (SELECT 1 FROM [dbo].[MenuItem] WHERE Route = N'/menu-groups')
BEGIN
	DECLARE @adminGroup int = (SELECT MenuGroup_pkid FROM [dbo].[MenuItem] WHERE Route = N'/app-roles');
	IF @adminGroup IS NULL SELECT TOP 1 @adminGroup = pkid FROM [dbo].[MenuGroup] WHERE LabelEn = N'Admin' ORDER BY pkid;
	IF @adminGroup IS NOT NULL
		INSERT INTO [dbo].[MenuItem] (MenuGroup_pkid, LabelZh, LabelEn, Route, Icon, DisplayOrder)
		SELECT @adminGroup, N'選單管理', N'Menu', N'/menu-groups', N'pi pi-bars', ISNULL(MAX(DisplayOrder), 0) + 1
		FROM [dbo].[MenuItem] WHERE MenuGroup_pkid = @adminGroup;
END
GO

-- 選單權限 Menu authorization (Admin only, like the Menu editor).
IF NOT EXISTS (SELECT 1 FROM [dbo].[MenuItem] WHERE Route = N'/menu-authorizations')
BEGIN
	DECLARE @adminGroup int = (SELECT MenuGroup_pkid FROM [dbo].[MenuItem] WHERE Route = N'/menu-groups');
	IF @adminGroup IS NULL SELECT TOP 1 @adminGroup = pkid FROM [dbo].[MenuGroup] WHERE LabelEn = N'Admin' ORDER BY pkid;
	IF @adminGroup IS NOT NULL
		INSERT INTO [dbo].[MenuItem] (MenuGroup_pkid, LabelZh, LabelEn, Route, Icon, DisplayOrder)
		SELECT @adminGroup, N'選單權限', N'Menu Auth', N'/menu-authorizations', N'pi pi-lock', ISNULL(MAX(DisplayOrder), 0) + 1
		FROM [dbo].[MenuItem] WHERE MenuGroup_pkid = @adminGroup;
END
GO

-- Token 使用量 Token usage (every signed-in user: own rows; Admin: everyone's). Needs database/token-usage.sql.
IF NOT EXISTS (SELECT 1 FROM [dbo].[MenuItem] WHERE Route = N'/token-usages')
BEGIN
	DECLARE @homeGroup int = (SELECT MenuGroup_pkid FROM [dbo].[MenuItem] WHERE Route = N'/featured-promo-items');
	IF @homeGroup IS NULL SELECT TOP 1 @homeGroup = pkid FROM [dbo].[MenuGroup] WHERE LabelEn = N'Home' ORDER BY pkid;
	IF @homeGroup IS NOT NULL
		INSERT INTO [dbo].[MenuItem] (MenuGroup_pkid, LabelZh, LabelEn, Route, Icon, DisplayOrder)
		SELECT @homeGroup, N'Token 使用量', N'Token usage', N'/token-usages', N'pi pi-chart-bar', ISNULL(MAX(DisplayOrder), 0) + 1
		FROM [dbo].[MenuItem] WHERE MenuGroup_pkid = @homeGroup;
END
GO

-- Token 使用量總覽 Token usage overview (dashboard over the same rows as Token 使用量), listed just before it.
IF NOT EXISTS (SELECT 1 FROM [dbo].[MenuItem] WHERE Route = N'/token-dashboard')
BEGIN
	DECLARE @usageGroup int, @usageOrder int;
	SELECT @usageGroup = MenuGroup_pkid, @usageOrder = DisplayOrder FROM [dbo].[MenuItem] WHERE Route = N'/token-usages';
	IF @usageGroup IS NOT NULL
	BEGIN
		UPDATE [dbo].[MenuItem] SET DisplayOrder = DisplayOrder + 1
		WHERE MenuGroup_pkid = @usageGroup AND DisplayOrder >= @usageOrder;
		INSERT INTO [dbo].[MenuItem] (MenuGroup_pkid, LabelZh, LabelEn, Route, Icon, DisplayOrder)
		VALUES (@usageGroup, N'Token 使用量總覽', N'Token usage overview', N'/token-dashboard', N'pi pi-chart-line', @usageOrder);
	END
END
GO

-- 我的 API 金鑰 My API keys (every signed-in user manages their own keys).
IF NOT EXISTS (SELECT 1 FROM [dbo].[MenuItem] WHERE Route = N'/api-keys')
BEGIN
	DECLARE @homeGroup int = (SELECT MenuGroup_pkid FROM [dbo].[MenuItem] WHERE Route = N'/token-usages');
	IF @homeGroup IS NULL SELECT TOP 1 @homeGroup = pkid FROM [dbo].[MenuGroup] WHERE LabelEn = N'Home' ORDER BY pkid;
	IF @homeGroup IS NOT NULL
		INSERT INTO [dbo].[MenuItem] (MenuGroup_pkid, LabelZh, LabelEn, Route, Icon, DisplayOrder)
		SELECT @homeGroup, N'我的 API 金鑰', N'My API keys', N'/api-keys', N'pi pi-key', ISNULL(MAX(DisplayOrder), 0) + 1
		FROM [dbo].[MenuItem] WHERE MenuGroup_pkid = @homeGroup;
END
GO
