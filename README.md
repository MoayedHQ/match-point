# Match Point

A complete competitive FiveM server designed for team based gameplay and ranked matches with dedicated arenas and fully integrated gameplay systems

Built to deliver a competitive experience with custom interfaces and centralized configuration alongside comprehensive administration tools

## Features

### Ranked System

- 1v1 and 2v2 and 5v5 competitive game modes
- Delivery game mode
- Party and friends system
- Interactive map voting
- Competitive ranking points and tiers
- Dedicated podium for the top three players

### Maps and Arenas

- 9 dedicated competitive arenas
- Fully equipped main lobby

### Economy and Inventory

- Earn coins by winning matches
- Dedicated shop for skins and effects and vehicles
- Integrated inventory system
- Automatically replenished starter items

### User Interface

- Custom HUD
- Chat system
- Main menu
- Radio with multiple frequencies
- Notification system

### Administration

- Comprehensive in-game administration panel
- Player punishment system
- Jail system
- Player reporting system
- Integrated anti-cheat system
- Discord activity logging

### Discord Integration

- Automatic staff permission synchronization with Discord roles
- Automatic creation of Discord log channels
- Optional integration with centralized configuration

## Requirements

Make sure the following requirements are available before starting the server

| Requirement | Description |
| --- | --- |
| FiveM Server Artifacts | Recommended build from Cfx.re |
| OneSync | Required for server synchronization |
| MySQL or MariaDB | Database management |
| Server License | Available at [Cfx.re Portal](https://portal.cfx.re/) |
| Discord Bot | Optional with Server Members Intent enabled |

## Installation

### Step 01 — Server Artifacts

Download the recommended FiveM Server Artifacts and extract the files into the `FXServer` directory

### Step 02 — Database

Install MySQL or MariaDB and configure the database connection inside `cfg/secrets.cfg`

The database and required tables are automatically created when launching `start-server.bat`

If automatic database creation fails you can manually create an empty database with the same name using phpMyAdmin or HeidiSQL

### Step 03 — Server Configuration

Open `cfg/secrets.cfg` and configure the required credentials

- Server license key
- Database connection
- Discord bot token if Discord integration is enabled

### Step 04 — Owner Permissions

Open `cfg/permissions.cfg` and add your FiveM player license identifier to receive Owner permissions

### Step 05 — Discord Configuration

If you want to enable Discord integration configure the following files

```text
cfg/discord.cfg
resources/[matchpoint]/[core]/mp_config/server/discord.lua
```

Update the Discord server information and staff role identifiers according to your Discord server

### Step 06 — Launch the Server

Start the server using the following file

```text
start-server.bat
```

### Step 07 — Discord Log Channels

Run the following command in the server console if Discord integration is enabled

```text
buildrooms
```

The bot will automatically create the required Discord log channels

For detailed configuration instructions refer to [CONFIG.md](https://github.com/i-StarKK/match-point/blob/main/CONFIG.md)

## Project Structure

The project follows an organized resource structure designed to simplify development and configuration and maintenance

```text
Match Point/
├── FXServer/
├── cfg/
├── resources/
│   ├── [matchpoint]/
│   │   ├── [core]/
│   │   ├── [gameplay]/
│   │   ├── [interface]/
│   │   ├── [maps]/
│   │   └── [staff]/
│   └── [dependencies]/
├── start-server.bat
├── CONFIG.md
└── README.md
```

| Directory | Description |
| --- | --- |
| `cfg/` | Server configuration and permissions and resource startup order |
| `[core]` | Core library and configuration and accounts and permissions and Discord integration and identity |
| `[gameplay]` | Spawn and character customization and inventory and ranked and shop and world systems |
| `[interface]` | HUD and chat and main menu and notifications and radio |
| `[maps]` | Competitive arenas and main lobby |
| `[staff]` | Administration and punishments and jail and reports and anti-cheat |
| `[dependencies]` | External dependencies including oxmysql and pma-voice |

## Resource Architecture

Each resource follows a consistent structure based on its functionality

```text
resource/
├── fxmanifest.lua
├── client/
├── server/
├── shared/
└── web/
    ├── src/
    └── dist/
```

| Directory | Purpose |
| --- | --- |
| `fxmanifest.lua` | Resource manifest and metadata |
| `client/` | Client side logic |
| `server/` | Server side logic |
| `shared/` | Shared logic and configuration |
| `web/src/` | Interface source files |
| `web/dist/` | Production ready interface files |

## Interface Development

All interfaces are prebuilt and ready for production

No additional build steps are required to start the server

If you make changes to an interface you will need to rebuild it before the changes become available in-game

### Rebuild an Interface

Navigate to the `web` directory of the resource you want to modify

Example using the HUD resource

```bash
cd "resources/[matchpoint]/[interface]/mp_hud/web"
npm install
npm run build
```

Restart the resource after completing the build

### Interface Resources

| Category | Resources |
| --- | --- |
| Gameplay | `mp_appearance` `mp_inventory` `mp_ranked` `mp_shop` |
| Interface | `mp_chat` `mp_hud` `mp_menu` `mp_notify` `mp_radio` |
| Staff | `mp_admin` `mp_jail` `mp_punishments` `mp_reports` |

### Rebuild All Interfaces

Open Git Bash from the server root directory and execute the following command

```bash
for d in resources/\[matchpoint\]/*/*/web; do
    (cd "$d" && npm install && npm run build)
done
```

This command installs the required dependencies and rebuilds all available interfaces

## Troubleshooting

If an interface fails to load or displays a blank screen follow the steps below

### 01 — Verify Production Files

Make sure the affected resource contains the following files and directories

```text
web/dist/index.html
web/dist/assets/
```

Some download tools or repository configurations may exclude the `dist` directory

### 02 — Rebuild the Interface

Make sure [Node.js](https://nodejs.org/) version 18 or newer is installed

Navigate to the resource `web` directory and execute the following commands

```bash
npm install
npm run build
```

### 03 — Restart the Resource

Execute the following command in the server console

```text
ensure mp_hud
```

Replace `mp_hud` with the affected resource name

You can also restart the entire server if necessary

### 04 — Clear Server Cache

If the latest changes are not appearing in-game stop the server and remove the `cache` directory before restarting the server

### 05 — Review Console Errors

Open the client console using `F8` and check for interface or runtime errors

Review the server console to identify resource startup failures or server side errors

## Common Issues

| Issue | Recommended Solution |
| --- | --- |
| npm command not recognized | Install Node.js and reopen the terminal |
| Interface displays a blank screen | Verify production files and rebuild the interface |
| Interface buttons are not responding | Review client and server console errors |
| Voice or radio is not working | Make sure pma-voice starts before mp_radio in `cfg/resources.cfg` |
| Player data is not being saved | Verify the database connection in `cfg/secrets.cfg` |
| Menus are not opening | Verify that oxmysql and the required resources started successfully |
| Interface changes are not appearing | Rebuild the interface and restart the affected resource |

## Commands and Keybinds

| Command | Description |
| --- | --- |
| `F1` | Open the main menu |
| `F2` | Open the ranked menu |
| `F4` | Open the radio |
| `/ff` | Forfeit a ranked match |
| `/report` | Report a player |
| `buildrooms` | Generate Discord log channels from the server console |

## Configuration

Match Point provides centralized configuration to simplify server management and customization without requiring unnecessary changes to the internal resource logic

All available settings and configuration instructions are documented in [CONFIG.md](https://github.com/i-StarKK/match-point/blob/main/CONFIG.md)

## Dependencies

The following external resources are required to support core server functionality

| Resource | Purpose |
| --- | --- |
| [oxmysql](https://github.com/overextended/oxmysql) | Database connectivity and management |
| [pma-voice](https://github.com/AvarianKnight/pma-voice) | Voice communication and radio functionality |

All external resources remain subject to their respective licenses

---

**MATCH POINT**

Competitive by Design

Engineered by **Moayed**
