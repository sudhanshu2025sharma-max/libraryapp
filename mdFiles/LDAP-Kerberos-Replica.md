# IITD Mock Identity Stack — Complete Reference Document

**Version:** 1.0  
**Date:** November 2026  
**Environment:** Baadal VM (Ubuntu 24.04.5 LTS) at `10.17.9.161`  
**Purpose:** A complete mock replica of IIT Delhi's identity infrastructure (`oauth.iitd.ac.in` + Kerberos KDC + LDAP Directory) for local development and testing of applications before integrating with real IITD CSC credentials.

---

# Table of Contents

1. [Project Overview](#1-project-overview)
2. [Architecture](#2-architecture)
3. [System Information](#3-system-information)
4. [Complete Credentials Vault](#4-complete-credentials-vault)
5. [Installed Packages](#5-installed-packages)
6. [Directory Structure](#6-directory-structure)
7. [Service Configuration Details](#7-service-configuration-details)
8. [PostgreSQL Databases](#8-postgresql-databases)
9. [Kerberos Configuration](#9-kerberos-configuration)
10. [LDAP Configuration](#10-ldap-configuration)
11. [Django OAuth Provider](#11-django-oauth-provider)
12. [Routes & Endpoints Reference](#12-routes--endpoints-reference)
13. [Client Applications](#13-client-applications)
14. [Complete Authentication Flow](#14-complete-authentication-flow)
15. [How to Start All Services](#15-how-to-start-all-services)
16. [How to Stop All Services](#16-how-to-stop-all-services)
17. [How to Create New Users](#17-how-to-create-new-users)
18. [How to Add a New Client Application](#18-how-to-add-a-new-client-application)
19. [Troubleshooting](#19-troubleshooting)
20. [Migration to Production](#20-migration-to-production)
21. [Complete Uninstallation](#21-complete-uninstallation)

---

# 1. Project Overview

## 1.1 What We Built

A fully functional mock of the IIT Delhi authentication stack, consisting of:

| Real IITD Component | Our Mock Equivalent | Purpose |
|---|---|---|
| `oauth.iitd.ac.in` (OAuth2 server) | Django app on port 9999 | Issues OAuth2 tokens, validates logins |
| IITD Kerberos KDC | MIT Kerberos on port 7788 | Validates user passwords |
| IITD LDAP Directory | OpenLDAP on port 7389 | Stores user profile data |
| CSC Admin Interface | Django admin panel | Create/edit/delete users |
| Real IITD user database | PostgreSQL + LDAP | User records |

## 1.2 Why We Built It

- **Development before CSC credentials:** Test the full OAuth2 flow without waiting for real credentials
- **Offline development:** Work without needing access to real IITD infrastructure
- **Safe experimentation:** No risk of affecting real users
- **Drop-in replacement:** When CSC credentials arrive, change ONE config file to switch to production

## 1.3 Key Design Principles

- **Isolated:** Everything lives in `/opt/iitd-mock-identity/` — one directory
- **Uncommon ports:** 7788, 7749, 7389, 9999 — no conflict with standard services
- **Dynamic redirect URIs:** Any developer on any IP can test without registration
- **Production-grade storage:** PostgreSQL (not SQLite)
- **Clean removal:** Single uninstall script removes everything

---

# 2. Architecture

## 2.1 High-Level Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│  IITD CAMPUS NETWORK                                                │
│                                                                     │
│  ┌─────────────────┐       ┌──────────────────────────────────┐     │
│  │  Developer PC   │       │  Baadal VM (10.17.9.161)         │     │
│  │                 │       │                                   │     │
│  │  Flask / Django │       │  Mock IITD Identity Stack:        │     │
│  │  App on :8000   │◄─────►│                                   │     │
│  │                 │       │  ├── Kerberos KDC    (:7788)     │     │
│  │  Config:        │       │  ├── Kerberos Admin  (:7749)     │     │
│  │  OAUTH_BASE =   │       │  ├── OpenLDAP        (:7389)     │     │
│  │  10.17.9.161    │       │  ├── PostgreSQL      (:5432)     │     │
│  │  :9999          │       │  └── OAuth2 Provider (:9999)      │     │
│  │                 │       │       └── Django + Admin Panel    │     │
│  └─────────────────┘       └──────────────────────────────────┘     │
└─────────────────────────────────────────────────────────────────────┘
```

## 2.2 Request Flow

```
1. User opens app
   └──► http://developer-pc:8000/

2. User clicks "Login with IITD SSO"
   └──► Redirect to http://10.17.9.161:9999/oauth/authorize/
          ?client_id=lib_test_2024
          &redirect_uri=http://developer-pc:8000/callback/
          &response_type=code

3. User enters Kerberos credentials
   └──► Django calls kinit → Kerberos KDC (port 7788)
          └──► KDC validates password

4. OAuth provider generates auth code
   └──► Redirect to http://developer-pc:8000/callback/?code=xyz

5. App exchanges code for access token
   └──► POST http://10.17.9.161:9999/oauth/token/
          with client_id + client_secret

6. App fetches user profile
   └──► GET http://10.17.9.161:9999/oauth/userinfo/
          └──► Django queries LDAP (port 7389)
                └──► Returns name, email, dept, category

7. App shows dashboard
```

---

# 3. System Information

| Item | Value |
|---|---|
| **VM IP** | `10.17.9.161` |
| **OS** | Ubuntu 24.04.5 LTS (Noble Numbat) |
| **Kernel** | Linux |
| **Architecture** | x86_64 |
| **RAM** | 7.8 GB total (6.4 GB available) |
| **Disk** | 79 GB total (51 GB free in /opt) |
| **System User** | `baadalvm` |
| **Sudo Password** | (your Baadal VM password) |

---

# 4. Complete Credentials Vault

**⚠️ These are TEST credentials for development only. Never use in production.**

## 4.1 PostgreSQL

| Field | Value |
|---|---|
| Version | 16.15 |
| Host | `127.0.0.1` (localhost) |
| Port | `5432` |
| Superuser | `postgres` (OS authentication) |
| App User | `iitd_mock` |
| App Password | `MockDbPass2024!` |

## 4.2 Kerberos

| Field | Value |
|---|---|
| Realm | `IITD.TEST` |
| KDC Host | `10.17.9.161` |
| KDC Port | `7788` |
| Kadmin Port | `7749` |
| Master Database Password | `KerbMaster2024!` |
| Config File | `/opt/iitd-mock-identity/config/krb5.conf` |
| KDC Config File | `/opt/iitd-mock-identity/config/kdc.conf` |

### 4.2.1 Kerberos Principals

| Principal | Password | Role |
|---|---|---|
| `admin/admin@IITD.TEST` | `AdminPass2024!` | Kerberos administrator |
| `student01@IITD.TEST` | `Student2024!` | Test B.Tech student |
| `faculty01@IITD.TEST` | `Faculty2024!` | Test faculty member |
| `staff01@IITD.TEST` | `Staff2024!` | Test library staff |

## 4.3 OpenLDAP

| Field | Value |
|---|---|
| Version | 2.6.10 |
| Host | `10.17.9.161` |
| Port | `7389` |
| Base DN | `dc=iitd,dc=test` |
| Admin DN | `cn=admin,dc=iitd,dc=test` |
| Admin Password | `Admin123` |
| People OU | `ou=People,dc=iitd,dc=test` |
| Departments OU | `ou=Departments,dc=iitd,dc=test` |

## 4.4 Django OAuth Provider

| Field | Value |
|---|---|
| Framework | Django 5.x |
| Host | `10.17.9.161` |
| Port | `9999` |
| Django SECRET_KEY | `iitd-mock-oauth-secret-key-change-in-production` |
| Database | PostgreSQL (`iitd_mock_oauth`) |
| Virtual Environment | `/opt/iitd-mock-identity/oauth-provider/venv/` |

### 4.4.1 Admin Panel

| Field | Value |
|---|---|
| URL | `http://10.17.9.161:9999/admin-login/` |
| Username | `admin` |
| Password | `Admin123` |

### 4.4.2 Registered OAuth Client

| Field | Value |
|---|---|
| App Name | `IIT Delhi Central Library App` |
| client_id | `lib_test_2024` |
| client_secret | `test_secret_abc123xyz` |
| Default redirect_uri | Dynamic (accepts any) |

---

# 5. Installed Packages

## 5.1 System Packages (APT)

### PostgreSQL Stack
```bash
postgresql                    (16.15)
postgresql-contrib            (16.15)
libpq-dev                     (16.15)
```

### Kerberos Stack
```bash
krb5-kdc                      (1.20.1-6ubuntu2.10)
krb5-admin-server             (1.20.1-6ubuntu2.10)
krb5-user                     (1.20.1-6ubuntu2.10)
krb5-config                   (2.7)
krb5-locales                  (1.20.1-6ubuntu2.10)
libgssapi-krb5-2              (1.20.1-6ubuntu2.10)
libkrb5-3                     (1.20.1-6ubuntu2.10)
libkrb5support0               (1.20.1-6ubuntu2.10)
```

### LDAP Stack
```bash
slapd                         (2.6.10+dfsg-0ubuntu0.24.04.1)
ldap-utils                    (2.6.10+dfsg-0ubuntu0.24.04.1)
libldap2-dev                  (for python-ldap compilation)
libsasl2-dev                  (for python-ldap compilation)
```

### Python Build Tools
```bash
python3-venv
python3-dev
build-essential
```

## 5.2 Python Packages (Inside venv)

Located in `/opt/iitd-mock-identity/oauth-provider/venv/`:

```
django                        (5.x)
psycopg2-binary               (PostgreSQL driver)
python-ldap                   (LDAP client)
requests                      (HTTP client)
```

---

# 6. Directory Structure

## 6.1 Complete Tree

```
/opt/iitd-mock-identity/
├── config/                              # All configuration files
│   ├── krb5.conf                        # Kerberos client config
│   ├── kdc.conf                         # Kerberos KDC config
│   ├── slapd.default                    # OpenLDAP service config
│   └── ldap.conf                        # LDAP client config
│
├── kerberos/                            # Kerberos database
│   ├── principal                        # Main database file
│   ├── principal.kadm5                  # Admin policy database
│   ├── principal.kadm5.lock             # Lock file
│   ├── principal.ok                     # Consistency marker
│   ├── .k5.IITD.TEST                    # Master key stash
│   └── kadm5.acl                        # Admin access control list
│
├── openldap/                            # LDAP data and scripts
│   └── populate.ldif                    # Initial LDAP data
│
├── oauth-provider/                      # Django OAuth2 application
│   ├── venv/                            # Python virtual environment
│   │   ├── bin/
│   │   ├── lib/python3.12/site-packages/
│   │   │   ├── django/
│   │   │   ├── psycopg2/
│   │   │   ├── ldap/
│   │   │   └── requests/
│   │   └── pyvenv.cfg
│   │
│   ├── oauthserver/                     # Django project
│   │   ├── __init__.py
│   │   ├── settings.py                  # Main settings (PostgreSQL config)
│   │   ├── urls.py                      # Root URL config
│   │   ├── wsgi.py
│   │   └── asgi.py
│   │
│   ├── provider/                        # Django app
│   │   ├── __init__.py
│   │   ├── models.py                    # OAuthClient, AuthCode, AccessToken, IITDUser
│   │   ├── views.py                     # All view logic (OAuth + Admin)
│   │   ├── urls.py                      # URL routes
│   │   ├── admin.py
│   │   ├── apps.py
│   │   ├── migrations/                  # Database migrations
│   │   └── templates/provider/
│   │       ├── oauth_login.html         # Kerberos login page
│   │       ├── admin_login.html         # Admin login
│   │       ├── admin_dashboard.html     # Admin dashboard
│   │       ├── admin_create_user.html   # Create user form
│   │       ├── admin_edit_user.html     # Edit user form
│   │       ├── admin_delete_user.html   # Delete confirmation
│   │       └── error.html
│   │
│   └── manage.py
│
├── logs/                                # Log files (future use)
│
└── scripts/                             # Utility scripts (future use)
```

## 6.2 System Files Modified

| File | Original Backed Up To | Purpose |
|---|---|---|
| `/etc/krb5.conf` | `/etc/krb5.conf.original` | Symlinked to our config |
| `/etc/krb5kdc/kdc.conf` | `/etc/krb5kdc/kdc.conf.original` | Symlinked to our config |
| `/etc/default/slapd` | `/etc/default/slapd.original` | Symlinked to our config |
| `/etc/ldap/ldap.conf` | `/etc/ldap/ldap.conf.original` | Symlinked to our config |
| `/etc/sudoers.d/kadmin-mock` | (new file) | Allows passwordless kadmin.local |

---

# 7. Service Configuration Details

## 7.1 Service Ports Summary

| Service | Port | Protocol | Bind Address |
|---|---|---|---|
| PostgreSQL | 5432 | TCP | 127.0.0.1 |
| Kerberos KDC | 7788 | TCP+UDP | 0.0.0.0 |
| Kerberos Admin | 7749 | TCP | 0.0.0.0 |
| OpenLDAP | 7389 | TCP | 10.17.9.161 |
| Django OAuth | 9999 | TCP | 0.0.0.0 |

## 7.2 Systemd Services

| Service | Status | Management |
|---|---|---|
| `postgresql` | enabled, active | `sudo systemctl {start,stop,restart} postgresql` |
| `krb5-kdc` | enabled, active | `sudo systemctl {start,stop,restart} krb5-kdc` |
| `krb5-admin-server` | enabled, active | `sudo systemctl {start,stop,restart} krb5-admin-server` |
| `slapd` | enabled, active | `sudo systemctl {start,stop,restart} slapd` |
| Django OAuth | manual | `python manage.py runserver 0.0.0.0:9999` |

---

# 8. PostgreSQL Databases

## 8.1 Overview

PostgreSQL 16.15 was installed fresh. Three separate databases were created for clean separation of concerns.

## 8.2 Database: `iitd_mock_oauth`

**Owner:** `iitd_mock`  
**Purpose:** Stores OAuth2 clients, authorization codes, access tokens, and user records for the Django OAuth provider.

### Tables (created by Django migrations)

| Table | Purpose |
|---|---|
| `provider_oauthclient` | Registered applications (client_id, client_secret, redirect_uri) |
| `provider_authcode` | Temporary authorization codes (one-time use, 10-min expiry) |
| `provider_accesstoken` | Active access tokens (1-hour expiry) |
| `provider_iitduser` | Mirror of LDAP users in PostgreSQL (for admin panel browsing) |
| `auth_user` | Django built-in user table (not used) |
| `django_session` | Django sessions (for admin panel login) |
| `django_migrations` | Migration history |
| `django_content_type` | Django content type framework |

### Key Records

**`provider_oauthclient`:**
```
app_name:      IIT Delhi Central Library App
client_id:     lib_test_2024
client_secret: test_secret_abc123xyz
is_active:     true
```

**`provider_iitduser`:** (3 pre-loaded users)
```
STUDENT01 | Rahul Sharma      | Computer Science  | B.Tech
FACULTY01 | Dr. Priya Gupta   | Computer Science  | Faculty
STAFF01   | Amit Kumar        | Central Library   | Staff
```

## 8.3 Database: `iitd_mock_ldap`

**Owner:** `iitd_mock`  
**Purpose:** Reserved for future use. Could mirror LDAP data for faster queries or audit logging.

**Currently:** Empty. LDAP data lives in the LDAP server itself (slapd's MDB backend).

## 8.4 Database: `iitd_mock_admin`

**Owner:** `iitd_mock`  
**Purpose:** Reserved for future admin-specific data (audit logs, admin actions, approval workflows).

**Currently:** Empty.

## 8.5 PostgreSQL Access

```bash
# Connect as postgres superuser
sudo -u postgres psql

# Connect as app user to oauth database
psql -h 127.0.0.1 -U iitd_mock -d iitd_mock_oauth
# Password: MockDbPass2024!

# List all databases
sudo -u postgres psql -l

# Backup a database
pg_dump -h 127.0.0.1 -U iitd_mock iitd_mock_oauth > backup.sql
```

---

# 9. Kerberos Configuration

## 9.1 krb5.conf (Client Configuration)

**Location:** `/opt/iitd-mock-identity/config/krb5.conf`  
**Symlinked from:** `/etc/krb5.conf`

```ini
[libdefaults]
    default_realm = IITD.TEST
    kdc_timesync = 1
    ccache_type = 4
    forwardable = true
    proxiable = true
    rdns = false
    fcc-mit-ticketflags = true

[realms]
    IITD.TEST = {
        kdc = 10.17.9.161:7788
        admin_server = 10.17.9.161:7749
    }

[domain_realm]
    .iitd.test = IITD.TEST
    iitd.test = IITD.TEST
```

## 9.2 kdc.conf (KDC Server Configuration)

**Location:** `/opt/iitd-mock-identity/config/kdc.conf`  
**Symlinked from:** `/etc/krb5kdc/kdc.conf`

```ini
[kdcdefaults]
    kdc_ports = 7788
    kdc_tcp_ports = 7788

[realms]
    IITD.TEST = {
        database_name = /opt/iitd-mock-identity/kerberos/principal
        admin_keytab = FILE:/opt/iitd-mock-identity/kerberos/kadm5.keytab
        acl_file = /opt/iitd-mock-identity/kerberos/kadm5.acl
        key_stash_file = /opt/iitd-mock-identity/kerberos/.k5.IITD.TEST
        kdc_ports = 7788
        kdc_tcp_ports = 7788
        kadmind_port = 7749
        max_life = 10h 0m 0s
        max_renewable_life = 7d 0h 0m 0s
        default_principal_flags = +preauth
    }
```

## 9.3 kadm5.acl (Admin Access Control)

**Location:** `/opt/iitd-mock-identity/kerberos/kadm5.acl`

```
*/admin@IITD.TEST *
```

This grants full admin privileges to any principal with `/admin` suffix.

## 9.4 Common Kerberos Commands

```bash
# Set config path
export KRB5_CONFIG=/opt/iitd-mock-identity/config/krb5.conf

# Authenticate (get TGT)
kinit student01@IITD.TEST

# View current tickets
klist

# Destroy tickets
kdestroy

# Change password
kpasswd student01@IITD.TEST

# Admin: list all principals
sudo kadmin.local -r IITD.TEST -q "listprincs"

# Admin: create user
sudo kadmin.local -r IITD.TEST -q "addprinc -pw PASSWORD username@IITD.TEST"

# Admin: delete user
sudo kadmin.local -r IITD.TEST -q "delprinc -force username@IITD.TEST"

# Admin: change user password
sudo kadmin.local -r IITD.TEST -q "cpw -pw NEWPASS username@IITD.TEST"
```

---

# 10. LDAP Configuration

## 10.1 Directory Structure

```
dc=iitd,dc=test                                 # Base DN (root)
├── ou=People                                   # All users
│   ├── uid=student01                           # User: Rahul Sharma
│   ├── uid=faculty01                           # User: Dr. Priya Gupta
│   └── uid=staff01                             # User: Amit Kumar
│
└── ou=Departments                              # All departments
    ├── cn=Computer Science
    ├── cn=Electrical Engineering
    ├── cn=Mechanical Engineering
    ├── cn=Civil Engineering
    ├── cn=Chemical Engineering
    ├── cn=Physics
    ├── cn=Mathematics
    ├── cn=Chemistry
    ├── cn=Humanities and Social Sciences
    └── cn=Management Studies
```

## 10.2 User Entry Schema

Each user uses the `inetOrgPerson` objectClass with these attributes:

| LDAP Attribute | Meaning | Example |
|---|---|---|
| `uid` | Username/login | `student01` |
| `cn` | Common Name (full name) | `Rahul Sharma` |
| `givenName` | First name | `Rahul` |
| `sn` | Surname | `Sharma` |
| `mail` | Email | `2024cs10001@iitd.ac.in` |
| `telephoneNumber` | Phone | `+91-9876543210` |
| `title` | Job title | `B.Tech Student` |
| `departmentNumber` | Department | `Computer Science` |
| `employeeType` | Category | `B.Tech` |
| `employeeNumber` | Entry number | `2024CS10001` |
| `ou` | Programme/role | `B.Tech CSE 2024` |

## 10.3 Common LDAP Commands

```bash
# Search for all users
ldapsearch -x -H ldap://10.17.9.161:7389 \
  -D "cn=admin,dc=iitd,dc=test" -w "Admin123" \
  -b "ou=People,dc=iitd,dc=test" "(objectClass=inetOrgPerson)"

# Search for a specific user
ldapsearch -x -H ldap://10.17.9.161:7389 \
  -D "cn=admin,dc=iitd,dc=test" -w "Admin123" \
  -b "dc=iitd,dc=test" "(uid=student01)"

# List all departments
ldapsearch -x -H ldap://10.17.9.161:7389 \
  -D "cn=admin,dc=iitd,dc=test" -w "Admin123" \
  -b "ou=Departments,dc=iitd,dc=test" "(objectClass=*)" cn

# Add a user from LDIF file
ldapadd -x -H ldap://10.17.9.161:7389 \
  -D "cn=admin,dc=iitd,dc=test" -w "Admin123" \
  -f user.ldif

# Delete a user
ldapdelete -x -H ldap://10.17.9.161:7389 \
  -D "cn=admin,dc=iitd,dc=test" -w "Admin123" \
  "uid=student01,ou=People,dc=iitd,dc=test"

# Export entire directory
sudo slapcat > ldap-backup.ldif
```

---

# 11. Django OAuth Provider

## 11.1 Project Layout

**Location:** `/opt/iitd-mock-identity/oauth-provider/`

```
oauth-provider/
├── manage.py
├── oauthserver/            # Django project
│   ├── settings.py         # PostgreSQL + Kerberos + LDAP config
│   └── urls.py
└── provider/               # Django app
    ├── models.py           # 4 models
    ├── views.py            # 10+ views
    ├── urls.py             # URL routing
    └── templates/
```

## 11.2 Django Models

### OAuthClient
Registered applications. Each app that wants to use OAuth gets a `client_id` and `client_secret`.

```python
client_id      CharField(100) unique
client_secret  CharField(200)
app_name       CharField(200)
redirect_uri   CharField(500)
is_active      BooleanField
created_at     DateTimeField
```

### AuthCode
Temporary authorization codes (OAuth2 Authorization Code flow). One-time use.

```python
code           CharField(100) unique
client         ForeignKey(OAuthClient)
entry_number   CharField(50)
redirect_uri   CharField(500)    # Dynamic — from request
created_at     DateTimeField
used           BooleanField
```

### AccessToken
Active access tokens (1-hour expiry).

```python
token          CharField(200) unique
client         ForeignKey(OAuthClient)
entry_number   CharField(50)
created_at     DateTimeField
expires_at     DateTimeField
```

### IITDUser
Mirror of LDAP users in PostgreSQL. Created when admin creates a user; written to all three systems (Kerberos + LDAP + PostgreSQL).

```python
entry_number        CharField(50) unique    # e.g., 2024CS10001
full_name           CharField(200)
first_name          CharField(100)
last_name           CharField(100)
email               EmailField
phone               CharField(20)
department          CharField(100)           # Choices
category            CharField(20)            # Choices
programme           CharField(100)
kerberos_principal  CharField(100)
is_active           BooleanField
created_at          DateTimeField
updated_at          DateTimeField
```

## 11.3 Available Categories

```
B.Tech    — B.Tech Student
M.Tech    — M.Tech Student
PhD       — PhD Scholar
Faculty   — Faculty
Staff     — Staff
PostDoc   — Post-Doctoral Fellow
```

## 11.4 Available Departments

```
Computer Science
Electrical Engineering
Mechanical Engineering
Civil Engineering
Chemical Engineering
Physics
Mathematics
Chemistry
Humanities and Social Sciences
Management Studies
Central Library
```

---

# 12. Routes & Endpoints Reference

## 12.1 OAuth2 / OIDC Endpoints

| Endpoint | Method | Purpose | Called By |
|---|---|---|---|
| `/oauth/authorize/` | GET+POST | Login page + credential validation | User's browser |
| `/oauth/token/` | POST | Exchange auth code for access token | Client app (server-to-server) |
| `/oauth/userinfo/` | GET | Fetch user profile from LDAP | Client app (server-to-server) |
| `/login.php` | GET+POST | Alias for `/oauth/authorize/` (IITD-style) | Legacy compatibility |
| `/token.php` | POST | Alias for `/oauth/token/` (IITD-style) | Legacy compatibility |
| `/userinfo.php` | GET | Alias for `/oauth/userinfo/` (IITD-style) | Legacy compatibility |
| `/.well-known/openid-configuration` | GET | OIDC discovery document | OIDC libraries |

## 12.2 Admin Panel Endpoints

| URL | Method | Purpose |
|---|---|---|
| `/admin-login/` | GET+POST | Admin login (username: `admin`, password: `Admin123`) |
| `/admin/` | GET | Dashboard — list all users and clients |
| `/admin/create/` | GET+POST | Create new user (Kerberos + LDAP + PostgreSQL) |
| `/admin/edit/<id>/` | GET+POST | Edit user (LDAP + PostgreSQL) |
| `/admin/delete/<id>/` | GET+POST | Delete user (Kerberos + LDAP + PostgreSQL) |
| `/admin/logout/` | GET | Admin logout |

## 12.3 Full URL Examples

```
# OAuth2 authorization request
http://10.17.9.161:9999/oauth/authorize/
  ?client_id=lib_test_2024
  &redirect_uri=http://YOUR_IP:8000/callback/
  &response_type=code
  &state=random_csrf_token

# OAuth2 token exchange (server-to-server POST)
http://10.17.9.161:9999/oauth/token/
  Body: grant_type=authorization_code
        &code=xyz
        &client_id=lib_test_2024
        &client_secret=test_secret_abc123xyz
        &redirect_uri=http://YOUR_IP:8000/callback/

# OAuth2 userinfo (server-to-server GET)
http://10.17.9.161:9999/oauth/userinfo/?entry_number=student01

# OIDC discovery
http://10.17.9.161:9999/.well-known/openid-configuration

# Admin panel
http://10.17.9.161:9999/admin-login/
```

---

# 13. Client Applications

## 13.1 How to Integrate Any App

Your app needs to implement the OAuth2 Authorization Code flow:

### Required configuration

```python
OAUTH_BASE_URL = "http://10.17.9.161:9999"
CLIENT_ID      = "lib_test_2024"
CLIENT_SECRET  = "test_secret_abc123xyz"
REDIRECT_URI   = "http://YOUR_APP_HOST:PORT/callback/"
```

### Step 1 — Redirect user to OAuth provider

```python
auth_url = (
    f"{OAUTH_BASE_URL}/oauth/authorize/"
    f"?client_id={CLIENT_ID}"
    f"&redirect_uri={REDIRECT_URI}"
    f"&response_type=code"
    f"&state={random_csrf_token}"
)
return redirect(auth_url)
```

### Step 2 — Handle callback

```python
@app.route('/callback/')
def callback():
    code = request.args.get('code')
    
    # Exchange code for access token
    token_response = requests.post(
        f"{OAUTH_BASE_URL}/oauth/token/",
        data={
            'grant_type': 'authorization_code',
            'code': code,
            'client_id': CLIENT_ID,
            'client_secret': CLIENT_SECRET,
            'redirect_uri': REDIRECT_URI,
        }
    )
    token_data = token_response.json()
    entry_number = token_data['entry_number']
    
    # Fetch user profile from LDAP
    profile = requests.get(
        f"{OAUTH_BASE_URL}/oauth/userinfo/",
        params={'entry_number': entry_number}
    ).json()
    
    # profile contains: full_name, email, department, category, etc.
    session['user'] = profile
    return redirect('/dashboard')
```

## 13.2 Supported Frameworks

Any framework works — the OAuth2 flow is standard:

- **Flask** — use `requests` library
- **Django** — use `requests` or `authlib`
- **FastAPI** — use `httpx` or `authlib`
- **Node.js** — use `axios` or `openid-client`
- **React/Vue** — use PKCE flow (implicit flow deprecated)

---

# 14. Complete Authentication Flow

## 14.1 Step-by-Step Protocol Trace

```
┌──────────────┐  ┌───────────────┐  ┌──────────────┐  ┌──────────┐  ┌──────────┐
│   Browser    │  │   Your App    │  │  OAuth :9999 │  │ KDC :7788│  │ LDAP:7389│
└──────┬───────┘  └───────┬───────┘  └──────┬───────┘  └────┬─────┘  └─────┬────┘
       │                  │                  │                │              │
   1.  │ GET /            │                  │                │              │
       ├─────────────────►│                  │                │              │
   2.  │ Show login page  │                  │                │              │
       │◄─────────────────┤                  │                │              │
   3.  │ Click "Login SSO"│                  │                │              │
       ├─────────────────►│                  │                │              │
   4.  │ Redirect to      │                  │                │              │
       │ /oauth/authorize │                  │                │              │
       │◄─────────────────┤                  │                │              │
   5.  │ GET /oauth/authorize?client_id=...&redirect_uri=...│                │
       ├──────────────────────────────────────►│              │              │
   6.  │ Show Kerberos login page              │              │              │
       │◄──────────────────────────────────────┤              │              │
   7.  │ POST username+password                │              │              │
       ├──────────────────────────────────────►│              │              │
   8.  │                  │                   │ kinit username@IITD.TEST    │
       │                  │                   ├─────────────►│              │
   9.  │                  │                   │ ✅ Password valid            │
       │                  │                   │◄─────────────┤              │
   10. │ Redirect to callback?code=xyz         │              │              │
       │◄──────────────────────────────────────┤              │              │
   11. │ GET /callback/?code=xyz               │              │              │
       ├─────────────────►│                  │                │              │
   12. │                  │ POST /oauth/token/                │              │
       │                  │ (code + client_id + client_secret)│              │
       │                  ├─────────────────►│                │              │
   13. │                  │ { access_token, entry_number }    │              │
       │                  │◄─────────────────┤                │              │
   14. │                  │ GET /oauth/userinfo/?entry_number=│              │
       │                  ├─────────────────►│                │              │
   15. │                  │                  │ LDAP search (uid=...)        │
       │                  │                  ├───────────────────────────────►│
   16. │                  │                  │ { cn, mail, department, ... }│
       │                  │                  │◄──────────────────────────────┤
   17. │                  │ { full_name, email, dept, category }             │
       │                  │◄─────────────────┤                │              │
   18. │ Redirect to /dashboard               │                │              │
       │◄─────────────────┤                   │                │              │
   19. │ Show user dashboard                   │                │              │
       │◄─────────────────┤                   │                │              │
```

## 14.2 Security Properties

| Property | How It's Achieved |
|---|---|
| Password never seen by app | Password only sent to OAuth provider, which validates via Kerberos |
| CSRF protection | `state` parameter |
| One-time auth codes | `AuthCode.used = True` after exchange |
| Token expiry | Access tokens expire after 1 hour |
| Client authentication | `client_id` + `client_secret` required for token exchange |
| Server-to-server | Token exchange happens from app server, not browser |

---

# 15. How to Start All Services

## 15.1 Start System Services (automatic on boot)

```bash
sudo systemctl start postgresql
sudo systemctl start krb5-kdc
sudo systemctl start krb5-admin-server
sudo systemctl start slapd
```

## 15.2 Start Django OAuth Provider (manual)

```bash
cd /opt/iitd-mock-identity/oauth-provider
source venv/bin/activate
python manage.py runserver 0.0.0.0:9999
```

**For background running (production-like):**

```bash
cd /opt/iitd-mock-identity/oauth-provider
source venv/bin/activate
nohup python manage.py runserver 0.0.0.0:9999 > /opt/iitd-mock-identity/logs/django.log 2>&1 &
```

## 15.3 Verify All Services Running

```bash
sudo ss -tlnp | grep -E ':(5432|7388|7749|7389|9999) '
```

Expected output:
```
LISTEN  0  244  127.0.0.1:5432   0.0.0.0:*  users:(("postgres",...))
LISTEN  0  5    0.0.0.0:7788     0.0.0.0:*  users:(("krb5kdc",...))
LISTEN  0  2    0.0.0.0:7749     0.0.0.0:*  users:(("kadmind",...))
LISTEN  0  2048 10.17.9.161:7389 0.0.0.0:*  users:(("slapd",...))
LISTEN  0  5    0.0.0.0:9999     0.0.0.0:*  users:(("python",...))
```

---

# 16. How to Stop All Services

```bash
# Stop Django (if running in background)
pkill -f "runserver 0.0.0.0:9999"

# Stop system services
sudo systemctl stop krb5-kdc
sudo systemctl stop krb5-admin-server
sudo systemctl stop slapd
sudo systemctl stop postgresql
```

---

# 17. How to Create New Users

## 17.1 Via Admin Panel (Recommended)

1. Open: `http://10.17.9.161:9999/admin-login/`
2. Login: `admin` / `Admin123`
3. Click "+ Create User"
4. Fill in the form:
   - Entry Number: `2024CS10002`
   - First Name: `Priya`
   - Last Name: `Patel`
   - Email: `2024cs10002@iitd.ac.in`
   - Department: Computer Science
   - Category: B.Tech
   - Password: `TestPass123`
5. Click "Create User in Kerberos + LDAP + DB"

**This creates the user in all three systems simultaneously.**

## 17.2 Via Command Line (Advanced)

```bash
# Create Kerberos principal
sudo kadmin.local -r IITD.TEST -q "addprinc -pw TestPass123 username@IITD.TEST"

# Create LDAP entry (save as /tmp/newuser.ldif)
cat > /tmp/newuser.ldif << 'EOF'
dn: uid=username,ou=People,dc=iitd,dc=test
objectClass: inetOrgPerson
objectClass: organizationalPerson
objectClass: person
objectClass: top
uid: username
cn: Full Name
sn: Lastname
givenName: Firstname
mail: email@iitd.ac.in
departmentNumber: Computer Science
employeeType: B.Tech
employeeNumber: 2024CS10002
EOF

ldapadd -x -H ldap://10.17.9.161:7389 \
  -D "cn=admin,dc=iitd,dc=test" -w "Admin123" \
  -f /tmp/newuser.ldif
```

---

# 18. How to Add a New Client Application

When you want another app to use this OAuth provider:

```bash
cd /opt/iitd-mock-identity/oauth-provider
source venv/bin/activate

python manage.py shell << 'EOF'
from provider.models import OAuthClient

client = OAuthClient.objects.create(
    app_name="Your App Name",
    client_id="your_app_2024",
    client_secret="your_secret_xyz",
    redirect_uri="http://default-redirect.example.com/callback/",
)
print(f"Created: {client.client_id} / {client.client_secret}")
EOF
```

Give your app:
- `OAUTH_BASE_URL = "http://10.17.9.161:9999"`
- `CLIENT_ID = "your_app_2024"`
- `CLIENT_SECRET = "your_secret_xyz"`
- `REDIRECT_URI = "http://your-app-host/callback/"`

---

# 19. Troubleshooting

## 19.1 Common Issues

### "Connection refused" on port 9999
```bash
# Check if Django is running
sudo ss -tlnp | grep 9999

# If not, start it
cd /opt/iitd-mock-identity/oauth-provider && source venv/bin/activate && python manage.py runserver 0.0.0.0:9999
```

### "Pre-authentication failed" when logging in
- Wrong password. Check the credentials vault above.

### "Client not found in Kerberos database"
- The principal doesn't exist. Create it via admin panel or `kadmin.local`.

### "User not found in LDAP directory" in dashboard
- The LDAP entry doesn't exist for this user. Create it via admin panel.

### LDAP returns "Can't contact LDAP server"
- Wrong port. Use `-H ldap://10.17.9.161:7389`.

### Kerberos commands fail with "Cannot find KDC"
```bash
# Export the config path
export KRB5_CONFIG=/opt/iitd-mock-identity/config/krb5.conf
```

## 19.2 Log Locations

| Service | Log Location |
|---|---|
| PostgreSQL | `/var/log/postgresql/postgresql-16-main.log` |
| Kerberos KDC | `/var/log/krb5kdc.log` |
| Kerberos Admin | `/var/log/kadmind.log` |
| OpenLDAP | `/var/log/syslog` (grep slapd) |
| Django | Terminal output (or `/opt/iitd-mock-identity/logs/django.log` if nohup used) |

---

# 20. Migration to Production

When CSC provides real credentials, you only need to change **one config file** in your app:

## 20.1 Development Config (now)

```python
OAUTH_BASE_URL = "http://10.17.9.161:9999"
CLIENT_ID      = "lib_test_2024"
CLIENT_SECRET  = "test_secret_abc123xyz"
REDIRECT_URI   = "http://YOUR_HOST/callback/"
```

## 20.2 Production Config (after CSC credentials)

```python
OAUTH_BASE_URL = "https://oauth.iitd.ac.in"
CLIENT_ID      = "DQol4a4t...CSC_PROVIDED"
CLIENT_SECRET  = "CSC_PROVIDED_SECRET"
REDIRECT_URI   = "https://library.iitd.ac.in/callback/"
```

**No code changes needed.** The endpoint paths might be slightly different — adjust `/oauth/authorize/` to `/login.php` if CSC uses PHP-style URLs (we support both).

## 20.3 Migration Checklist

- [ ] Receive `client_id` + `client_secret` from CSC
- [ ] Update `config.py` with production values
- [ ] Register production `redirect_uri` with CSC
- [ ] Test on a staging server first
- [ ] Update DNS/reverse proxy if needed
- [ ] Monitor logs for failed auth attempts
- [ ] Decommission mock stack (see Section 21)

---

# 21. Complete Uninstallation

To completely remove the mock identity stack from the Baadal VM:

## 21.1 Stop All Services

```bash
sudo systemctl stop krb5-kdc krb5-admin-server slapd
pkill -f "runserver 0.0.0.0:9999"
```

## 21.2 Drop PostgreSQL Databases

```bash
sudo -u postgres psql << 'EOF'
DROP DATABASE iitd_mock_oauth;
DROP DATABASE iitd_mock_ldap;
DROP DATABASE iitd_mock_admin;
DROP USER iitd_mock;
EOF
```

## 21.3 Remove System Package Configurations

```bash
sudo apt purge -y krb5-kdc krb5-admin-server krb5-user slapd ldap-utils
sudo rm -rf /etc/krb5kdc /etc/ldap /var/lib/ldap /var/lib/krb5kdc
```

## 21.4 Restore Original System Configs

```bash
sudo mv /etc/krb5.conf.original /etc/krb5.conf 2>/dev/null
sudo mv /etc/default/slapd.original /etc/default/slapd 2>/dev/null
sudo mv /etc/ldap/ldap.conf.original /etc/ldap/ldap.conf 2>/dev/null
sudo rm /etc/sudoers.d/kadmin-mock
```

## 21.5 Remove the Main Directory

```bash
sudo rm -rf /opt/iitd-mock-identity
```

## 21.6 Optional: Remove PostgreSQL

If no other apps use PostgreSQL:

```bash
sudo apt purge -y postgresql postgresql-contrib libpq-dev
sudo rm -rf /var/lib/postgresql /etc/postgresql
```

## 21.7 Verify Clean Removal

```bash
sudo ss -tlnp | grep -E ':(5432|7788|7749|7389|9999) '
# Should return nothing

ls /opt/iitd-mock-identity 2>&1
# Should say "No such file or directory"

which kinit klist kadmin.local slapd psql
# Should return nothing
```

---

# 22. Quick Reference Cheat Sheet

## Essential URLs

| What | URL |
|---|---|
| OAuth login (start flow) | `http://10.17.9.161:9999/oauth/authorize/?client_id=lib_test_2024&redirect_uri=YOUR_URL&response_type=code` |
| Admin panel | `http://10.17.9.161:9999/admin-login/` |
| OIDC discovery | `http://10.17.9.161:9999/.well-known/openid-configuration` |

## Essential Credentials

| What | Value |
|---|---|
| Admin panel | `admin` / `Admin123` |
| Test student | `student01` / `Student2024!` |
| Test faculty | `faculty01` / `Faculty2024!` |
| Test staff | `staff01` / `Staff2024!` |
| LDAP admin | `cn=admin,dc=iitd,dc=test` / `Admin123` |
| PostgreSQL | `iitd_mock` / `MockDbPass2024!` |
| OAuth client_id | `lib_test_2024` |
| OAuth client_secret | `test_secret_abc123xyz` |

## Essential Ports

| Service | Port |
|---|---|
| PostgreSQL | 5432 |
| Kerberos KDC | 7788 |
| Kerberos Admin | 7749 |
| OpenLDAP | 7389 |
| Django OAuth | 9999 |

## Essential Files

| What | Where |
|---|---|
| Main install directory | `/opt/iitd-mock-identity/` |
| Kerberos config | `/opt/iitd-mock-identity/config/krb5.conf` |
| KDC config | `/opt/iitd-mock-identity/config/kdc.conf` |
| Django app | `/opt/iitd-mock-identity/oauth-provider/` |
| Django venv | `/opt/iitd-mock-identity/oauth-provider/venv/` |
| Django settings | `/opt/iitd-mock-identity/oauth-provider/oauthserver/settings.py` |

---

**End of Document**

**Prepared for:** IIT Delhi Central Library App Project  
**Reference use only.** Keep this document secure as it contains all test credentials.
