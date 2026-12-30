# Changelog

# Unreleased

### Added

- Evict and Reconnect actions for nodes on the Node List and Node Detail pages
- Show volume definition and usable sizes from LINSTOR REST API 1.30.0 in Resource Overview and Node Detail, flagging each volume whose usable size is below its definition size
- Root and route error boundaries with stale lazy-chunk reload recovery

### Changed

- Load matching Ant Design and dayjs locales dynamically with the selected language, and keep `<html lang>` in sync
- Remove the unused Russian translation and Cyrillic Roboto font subset
- Split React and i18next runtimes out of the shared UI chunk (well below the 500 kB chunk limit) and remove `react-inlinesvg` in favor of build-time inline SVGs and safe data-URI custom SVG logos (also for files without an `xmlns`)
- Replace `react-js-cron` and `cron-parser` (and transitive `luxon`) with a built-in cron editor and parser (~110 kB smaller Schedule bundle, removing antd 6 `suffixIcon` deprecation warnings)
- Smaller download (~1.2 MiB reduction): self-hosted Roboto now ships as a variable woff2 subset, decorative background SVGs are compressed and deduplicated, and OCF resource-agent catalogs load on demand per platform in the DRBD Reactor editor

### Fixed

- Property editor adding a true/false property as off, and sending `false`, when its default is on
- Node detail staying outdated after the connection to the controller was interrupted
- DRBD Reactor editor endlessly retrying an agent catalog that fails to download; it now shows an error with a retry
- Cron editor showing English text in every language
- Storage Pool Overview chart not usable with the keyboard or a screen reader
- Header language selector, user menu, unofficial build action, and storage pool info tooltip not reachable with the keyboard; the user menu now opens on click, like the language selector

# 2.7.3 - 2026-12-15

### Added

- Live node and resource updates via LINSTOR SSE
- Evacuate and Restore actions for nodes, with EVACUATE and EVICTED status indicators

### Changed

- Smaller Storage Pool Overview chart bundle (~90% reduction)
- Faster Dashboard load by loading the chart with its data and deferring dialogs until opened
- Resource list fetched once per poll across views instead of once per view
- Neutral placeholder addresses in Grafana URL and auth token IP filter fields
- Update dependencies

### Fixed

- Node list not refreshing connection status while open
- Controller page appearing empty when the controller has no properties
- Create Network Interface defaulting to PLAIN:3366 on SSL clusters, allowing empty ports, and letting non-satellite interfaces be set active
- Redirect to HTTPS after enabling token auth always using port 3371 instead of the configured port
- Dashboard chart not highlighting the hovered node's bars and label
- Create Node and setup wizard always using PLAIN on SSL clusters (now default to the cluster's PLAIN/SSL setting)
- DRBD Reactor config showing as Stopped after saving until page reload
- Navigating between pages reloading and rewriting GUI settings in the key-value store
- Retrying a failed snapshot restore to a new resource failing with "already exists" (retries now resume from the failed step and reject already-deployed targets)

# 2.7.2 - 2026-11-25

### Changed

- Dashboard shown before the chart library has loaded
- Smaller download: lodash, axios, camelcase and bignumber.js no longer bundled
- Update dependencies

### Fixed

- Storage pool form not saying when the chosen nodes have no device in common
- Resource Overview showing OK for a resource definition that is placed on no node
- Spawn on create leaving the new resource definition behind when placing fails, and allowing a place count above the usable nodes
- Resource definition selects in Create Volume Definition and Create Resource not filtering as you type, and Enter picking an unrelated definition
- Resource Overview State showing OK while a replica disk is Inconsistent, Outdated, Failed or unexpectedly Diskless
- Resource Overview sync arrow with a made-up percentage for a volume DRBD is not syncing
- Storage Pool Overview tooltip showing raw <b> tags

# 2.7.1 - 2026-11-11

### Added

- Storage pools on several new devices
- Device size and type in the storage pool form
- Icons for sidebar entries inside a group
- Loading skeletons on detail pages, edit forms and the Dashboard

### Changed

- HA status read every second during evict, stop and start, only from the nodes of that resource
- Storage pool nodes picked without a Multiple Nodes switch
- Switches and checkboxes on the same line as their label
- Create and Submit wording on create buttons and dialogs
- Delete and Lost in row action menus shown as danger items
- Connection status and state in the Dashboard's Faulty Resource list tagged as in the Resource Overview
- Create on the DRBD Reactor page disabled when no node has DRBD Reactor, with a link to get it
- Update dependencies

### Fixed

- Spawn, Add Volume Group and schedule Edit open from anywhere on their menu row; a refused volume group keeps its dialog open, and the reply is toasted once
- Header faulty-resource icon opens the faulty resources list
- Dashboard showing all resources healthy while loading
- HA list during evict, stop and start
- HA page reading every node once more after a stop settles
- Spawn dialog losing a refused spawn
- Diskless pool on an existing device refused
- VSAN Physical Storage blanking the GUI
- Refused resize, clone, remote or backup reported wrongly
- Errors of a submit without a controller reply not shown
- Cluster setup wizard labels and HA guide VIP
- DRBD Reactor page showing a raw error per node for a config whose DRBD resource does not exist
- Unsupported build dialog sitting low on phones

# 2.7.0 - 2026-10-28

### Added

- Controller overview page
- Node detail page
- Active controller shown in the node list and About panel

### Changed

- Upgrade to React 19 and antd 6
- Complete translations in all languages
- Mobile-friendly layouts

### Fixed

- Cron schedules in the built GUI
- Resource group edit losing settings
- Dialogs showing values of the previous object

### Security

- Update dependencies to versions without known vulnerabilities

# 2.6.0 - 2026-09-08

### Added

- Dark mode
- Design system with shared UI components
- Controller HA setup script in the cluster setup wizard
- Quick spawn from a resource group on the resource overview
- Windows (WinDRBD) OCF agents in the agent editor
- LINBIT SDS version in the About panel

### Changed

- Gateway lists use the same search, selection and actions as other lists
- Upgrade dependencies and resolve all npm audit vulnerabilities

### Fixed

- Spawn form validation
- Dark mode text and colors on charts, tags and modals
- Button font weight and Select hover animation
- Empty UI version in the About panel

# 2.5.0 - 2026-07-01

### Added

- Auth token management page (create, list, and revoke controller authentication tokens)
- High Availability (HA) management page for drbd-reactor resources
- Initialize-cluster wizard to set up a new LINSTOR cluster from the GUI
- Option to disable controller token authentication from the settings page
- NFS-Ganesha backend support in Gateway (choose kernel or Ganesha per export)
- External file management (create, edit, delete files)

### Changed

- Apply the LINBIT brand color across the UI
- Standardize buttons and modal actions with the shared Button component
- Gate the auth tokens, HA, and controller auth features on LINSTOR REST API >= 1.28.0
- Mark the legacy Users page as deprecated
- Complete the Simplified Chinese (zh-CN) translations
- Upgrade dependencies and resolve all npm audit vulnerabilities

### Fixed

- Error report time range filter now works
- Storage pool charts: scope the dashboard highlight to the hovered node and clamp free capacity so thin-pool sentinels no longer break the graphs
- Show realtime sync progress on the resource overview page
- Fix the controller auth 401 loop that wiped tokens

### Security

- Stop logging plaintext credentials (passphrase, passwords, and the AES key) to the browser console

# 2.4.0 - 2026-03-30

### Added

- Platform info for node

### Changed

- Expand the sidebar by default
- Updated DRBD options and property definitions
- Improved Resource Group properties display

### Fixed

- Resource definition name validation in the create form
- Click area for actions on the resource overview and related list pages
- Keep users logged in after a successful password change
- Prevent blinking on Storage Pool charts
- Correct DRBD options boolean mapping from `true/false` to `no/yes`
- Correct `diskless_on_remaining` value handling

# 2.3.0 - 2026-01-12

### Changed

- LINSTOR-Gateway UI improvements and fixes
  - Gateway create form updates
  - Gateway list content updates

### Fixed

- iSCSI add volume failure bug
- Check faulty resource regularly
- Customer logo style
- Modal styling

# 2.2.0 - 2025-12-18

### Added

- Add resource to node
- Resize volume

### Changed

- Colors and styles on some pages

### Fixed

- Volume state error for multiple volumes and faulty resource list

# 2.1.0 - 2025-12-09

### Added

- Time range selector on node detail page
- Description for Grafana dashboard
- 404 page

### Fixed

- Reset admin password by LINSTOR client
- Removed redundant states on resource overview page
- Dashboard chart scrollbar

### Changed

- Theme color
- Tag colors on resource overview page

# 2.0.0 - 2025-11-20

### Added

- New modern UI design
- Prometheus / Grafana integration with embedded charts and dashboards

### Fixed

- User store migration logic from "users" to "**gui**users" namespace
- `vsanAvailable` flag reset when switching modes
- Storage pool name conflict prevention
- Various UI styling issues

# 1.9.10 - 2025-10-01

### Added

- Chunk splitting support to improve handling of large data payloads
- Option to skip the enforced admin password change in authentication workflow (for automation / migration scenarios)
- CloudStack maintenance mode support
- CloudStack / NFS tags displayed on the node list page for clearer role identification

### Fixed

- Removed the DRBD port field from the resource overview page
- Pagination data now refreshes correctly when "Show default" is checked on the Storage Pool related listing (previously stale results could appear)

### Changed

- Centralized KV store namespaces and admin credential constants to reduce duplication and ease future maintenance (internal refactor)
- GUI users namespace changed from "users" to "\_\_gui_users"

# 1.9.9 - 2025-08-05

### Added

- Translation support for 7 languages
- VM count display on node list page in CloudStack mode

### Fixed

- Don't show unsupport banner when the controller is unavailable
- Header tools in CloudStack mode
- Type warnings

# 1.9.8 - 2025-07-15

### Added

- Backup Count column to remote list
- Unit tests for key components (SizeInput, PropertyForm, utils)
- Snapshot restore to new resource functionality
- Request optimization on resource overview page

### Fixed

- Improve bulk delete UX and layout consistency
- Property form shows previous value on RG page
- Property editor incorrect item display after canceled deletion
- Correct error message for password reset failure
- Incorrect placement of user logo and add warning for oversized logos
- Display backup count only for s3_remotes
- Chart container style on node detail page
- Add check for resource selection when creating backup

### Changed

- Show properties and auto select filters on resource group list page
- Improve StoragePool chart display logic and responsiveness

# 1.9.7 - 2025-06-17

### Added

- HCI mode support
- New Logo and branding updates
- VSAN mode icons and visual enhancements

### Fixed

- Fixed gateway host configuration issues

# 1.9.6 - 2025-05-14

### Added

- Enhanced snapshot management:
  - Added snapshot rollback functionality
  - Added snapshot restore functionality
- Unlock LINSTOR system with passphrase
- Display creation status in backup list view
- Added back-to-top functionality
- Added PassphrasePrompt component for LINSTOR encryption
- Hide popups in development environment

### Changed

- Changed "NFS Targets" text to "NFS Exports"
- Reload page after unlock to update state

### Fixed

- Fixed back-to-top text display issue

# 1.9.5 - 2025-04-29

### Added

- Support for using a customized API host
- Added schedule detail view

### Fixed

- Initial value not shown when editing resource group
- Optimized create snapshot notification
- Refetch after inputting pass phrase

### Changed

- Optimized the logic of the unofficial modal
- Action style adjustment for all list pages

# 1.9.4 - 2025-04-08

### Added

- Added scheduled backup shipping

### Changed

- Icons for the main menu
- API for getting the LINSTOR cluster version
- Updated to the latest version of LINSTOR REST API

# 1.9.3 - 2025-03-18

### Fixed

- Fixed the loading indicator on the list pages
- Fixed the 404 error when creating a resource definition
- Fixed the white page error on the resource group creation page

# 1.9.2 - 2025-03-12

### Fixed

- Display issue of SP chart on the dashboard
- Display issue of aux properties on the resource overview

### Changed

- New property editor
- Replaced webpack with Vite as the build tool
- Adjusted page layout
- Removed PatternFly and other unnecessary dependencies

# 1.9.1 - 2025-02-27

### Fixed

- Fixed faulty resource list on the dashboard page
- Fixed missing aux properties on the resource overview page
- Fixed scrollbar issue on the dashboard page

### Changed

- Use different colors for different resource types on the dashboard page

# 1.9.0 - 2025-02-25

### Added

- new dashboard with more detailed information about storage pool and resources

### Fixed

- Blank page error in VSAN mode
- Used capacity exceeds 100 on node detail page

### Changed

- Actions styled on resource overview page
- Property editor entries for RD on resource overview page

# 1.8.9 - 2025-01-07

### Added

- Pagination on the resource overview page
- Display of the storage pool name on the resource overview page

### Fixed

- 404 error when accessing the resource group creation page

### Changed

- Page layout for better scrolling
- Improved the search functionality on the resource overview page
- Updated dependencies

# 1.8.8 - 2024-12-20

### Fixed

- Corrected the display of all sizes
- Resolved issues with incorrect connections status on the resource overview page in certain cases
- Fixed the resource group filtering issue on the resource overview page

# 1.8.7 - 2024-12-18

### Added

- Added a new Resource Overview page to display resource-related information
- Service IP input validation for iSCSI and NVMe-oF
- Prompt users to change their password when using default credentials

### Fixed

- Large sizes were displayed as "Infinity PiB"

### Changed

- Updated the icon for list actions

# 1.8.6 - 2024-11-20

### Added

- Support for internationalization (partially completed)
- check mylinbit status in VSAN mode

### Changed

- description and input style for grafana dashboard settings
- clear input values when switching SP type

# 1.8.5 - 2024-11-05

### Added

- Support for adding custom columns on the resource and volume pages
- Display volume capacity on the volume page
- Support for DRBD_DISKLESS and available node check in the create resource form

### Changed

- Allow users to remove added aux columns
- Changed the storage pool to optional on the create resource page

# 1.8.4 - 2024-10-22

### Added

- Support for creating storage pools with the ZFS device provider
- Loading status for node adding

### Fixed

- Debounced request for gateway host check
- Node edit page blank error
- Capacity on Storage Pools displaying NaN in some cases
- Refetching list when a Storage Pool is created
- Support status check for open-sourced LINSTOR GUI
- Installation instructions for LINSTOR GUI on a LINSTOR controller node

### Changed

- Reduced bundle size

# 1.8.3 - 2024-10-09

### Added

- More device provider types such as ZFS for storage pool creation
- Support for remote image URLs when customizing the logo

### Fixed

- Bug causing the node list to be empty when adding or removing nodes in VSAN Mode

# 1.8.2 - 2024-09-30

Added

- Toast log for recent operations : Implemented a toast log feature to display feedback on actions like user additions and deletions.
- Advanced options for Storage Pool create form : Added advanced options including SED and VDO settings during storage pool creation.
- Detailed settings for Gateway : Added more granular configuration options for the gateway.
- Tooltips for Storage Pool form : Tooltips added to the Storage Pool form to improve usability.
- Description text for Grafana dashboard settings : Added helpful description text to the Grafana dashboard settings section.
- GitHub Workflow integration : Integrated GitHub workflows for streamlined development processes.
- NGINX server in Docker : Implemented an NGINX server within Docker to enhance deployment options.

Changed

- Gateway status check : Added a check to ensure the gateway is operational before enabling it.

Fixed

- Code and log cleanup : Removed outdated codes and logs to maintain codebase hygiene.

# 1.8.1 - 2024-09-13

Fixed

- "Not enabled" error in certain cases
- Instructions for installing the LINSTOR GUI on a LINSTOR controller node
- Dependency vulnerabilities

# 1.8.0 - 2024-09-12

Changed

- LINSTOR GUI is now officially open source starting with this release

# 1.7.7 - 2024-09-05

Fixed

- VSAN link error on the error report page
- Select and delete error on the Storage Pool page
- Style issues on the resource group page
- Key-value store initialization error for GUI settings
- Grafana dashboard routing and link error

Added

- CI pipeline on GitLab
- SOS report download
- Create/edit passphrase

Changed

- Only admin users can access the settings page and the users page
- Renamed “Dashboard” to “Grafana Dashboard” on the settings page
- Textual changes on the Storage Pool page

# 1.7.6 - 2024-08-26

Fixed

- Field errors and validation in the resource creation form
- Resource form entry click behavior

Added

- Unlock LINSTOR passphrase from settings page
- Support for creating storage pools on different nodes simultaneously
- check node status(DISKLESS or not) before creating a resource snapshot

Changed

- Changed the behavior when clicking on the LINSTOR remote backup

# 1.7.5 - 2024-08-12

### Fixed

- add user click area

### Added

- support for managing remotes and backups
- links between pages
- view network usage information on node detail page
- add support for NFS xfs backend for VSAN mode and gateway mode

### Changed

- edit internal props on controller page & the UI for entering edit mode

# 1.7.4 - 2024-07-22

### Fixed

- dashboard charts display error
- node deletion and lost errors

### Added

- create Volume Definition
- edit prop on controller page

### Changed

- notification list filter

# 1.7.3 - 2024-07-09

### Fixed

- user authentication initialization error
- controller edit form initial value display error

# 1.7.2 - 2024-07-05

### Fixed

- style issue on user page
- export path for NSF target
- bulk deletion status error
- auto_evict_allow_eviction tip error
- dropdown menu vibrates

### Added

- controller page
- multi service IP addresses for iSCSI target creation

### Changed

- limit the number of NFS targets to 1 and support multiple volumes
- colors for pie chart and bar chart

# 1.7.1 - 2024-06-17

### Fixed

- gateway menu is not shown when gateway is enabled
- export path for NSF target
- bulk deletion error for resource/rg/vd
- iscsi list error in some cases

### Added

- resource connection status
- multi service IP addresses for iSCSI target creation
- gateway add volume error
- user authentication readonly for non-admin users

### Changed

- user authentication is shown by default
- the UI for gateway target

# 1.7.0 - 2024-06-03

### Fixed

- the amount of volume on dashboard is not correct
- update dependencies and fix security vulnerabilities

### Added

- new charts for nodes, resources and volumes
- search query for nodes, storage pools, resource groups, volumes, volume definitions, snapshots, error reports
- sync query string with URL
- volume definition page
- volume number on volume list page

### Changed

- new forms for creating and editing resources
- new chats for node detail page
- move ip address management to node detail page
- UI for uploading custom logo

# 1.6.4 - 2024-05-28

### Fixed

- Enable authentication error

# 1.6.3 - 2024-05-24

### Fixed

- VSAN Mode Input validation message for nqn
- VSAN Mode Issue with the unit of size input for "Grow" in certain cases
- VSAN Mode Retrieving the list again after "Grow" operation

# 1.6.2 - 2024-05-17

### Fixed

- VSAN Mode iSCSI target validation to identify and report errors more accurately
- VSAN Mode improved handling of fetching the updated list after creating or deleting entries

# 1.6.1 - 2024-04-24

### Fixed

- VSAN target creation error
- icons for VSAN Mode menu

# 1.6.0 - 2024-03-25

### Fixed

- Resolved persistence issue with side bar menu status.
- Addressed error occurring during gateway targets creation.

### Changed

- Separated VSAN mode from LINSTOR GUI for enhanced clarity and usability.

### Added

- Storage pool list with advanced search functionality.
- Enable/disable user authentication directly via the GUI.

# 1.5.3 - 2024-02-28

### Fixed

- no notifications when creating snapshot
- cannot enter VSAN mode error from URL

### Added

- added back to list on node detail page and error report detail page
- added node name / exception type fields on error report list page
- added sort by time, filter by controller/satellite type

# 1.5.2 - 2024-02-22

### Fixed

- resolved an issue with the node detail page displaying errors
- error report pagination issue
- wrong error number in about modal
- new version cache issue

### Added

- added the ability to view storage pool and resource information for individual nodes
- implemented the ability to search error reports by node
- introduced the functionality to search error reports within a specific time range

# 1.5.1 - 2024-02-01

### Fixed

- disable select volume since we don't not support delete the volume
- default credentials for user authentication
- fetch node list error on VSAN mode
- cannot add node after exiting VSAN mode

# 1.5.1~rc.1 - 2024-01-10

### Added

- exit VSAN mode on settings pages only if the VSAN mode is enabled
- migrate resource from one node to another
- no need to clear cache when update to latest version

### Fixed

- VSAN Mode node list ip error

## 1.5.0 - 2023-11-23

### Added

- VSAN Mode
- Add title for dashboard settings fields

### Fixed

- Massive toasts for creating snapshots
- Fix displaying settings value back
- Change "Nodes" to "Node" on creating storage pool
