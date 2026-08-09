# Critical Report Pattern KB — HackerOne Disclosed

**Corpus:** 992 raw rows → 992 unique disclosed critical reports. Generated 2026-08-09.

## Class Distribution

| Class | Reports | Top programs |
|---|---|---|
| Other | 431 | h1-ctf(75), deptofdefense(54), nodejs-ecosystem(28), ibb(23) |
| RCE | 212 | deptofdefense(50), nodejs-ecosystem(22), valve(17), gitlab(10) |
| Account Takeover | 105 | deptofdefense(24), mtn_group(7), eternal(7), h1-ctf(5) |
| SQL Injection | 54 | deptofdefense(7), ibm(4), informatica(4), mars(3) |
| XSS | 38 | uber(7), x(4), nodejs-ecosystem(4), basecamp(2) |
| SSRF | 34 | deptofdefense(7), stripo(3), curl(2), security(2) |
| Info Disclosure | 29 | deptofdefense(16), slack(2), starbucks(2), mtn_group(1) |
| Auth Bypass | 24 | rocket_chat(4), deptofdefense(4), mtn_group(2), ibb(2) |
| IDOR / Access Control | 22 | mtn_group(4), deptofdefense(3), ibm(3), semrush(2) |
| File Upload | 11 | deptofdefense(3), gitlab(2), bykea(1), mars(1) |
| Privilege Escalation | 10 | deptofdefense(2), shopify(2), ui(2), dust(1) |
| XXE | 7 | deptofdefense(2), adobe(1), elastic(1), starbucks(1) |
| Business Logic | 6 | ibb(3), yelp(1), h1-ctf(1), upserve(1) |
| CSRF | 3 | vkcom(1), ok(1), stripo(1) |
| SSTI | 3 | gitlab(2), informatica(1) |
| Race Condition | 2 | cosmos(1), deptofdefense(1) |
| GraphQL | 1 | security(1) |

## Recurring Title Patterns (ngrams — copy-paste signal)

### Other

- `remote command execution` ×8
- `unauthenticated arbitrary file` ×7
- `arbitrary file deletion` ×7
- `unauthenticated arbitrary file deletion` ×7
- `2006 2020 writeup` ×6
- `http request smuggling` ×5
- `2020 3187 unauthenticated` ×5
- `3187 unauthenticated arbitrary` ×5
- `2020 3187 unauthenticated arbitrary` ×5
- `3187 unauthenticated arbitrary file` ×5
- `2020 3187 unauthenticated arbitrary file` ×5
- `3187 unauthenticated arbitrary file deletion` ×5
- `heap buffer overflow` ×4
- `hacky holidays writeup` ×4
- `concatenates unsanitized input` ×4

### RCE

- `remote code execution` ×69
- `command injection insecure` ×9
- `injection insecure command` ×9
- `command injection insecure command` ×9
- `code execution website` ×8
- `remote code execution website` ×8
- `insecure command formatting` ×7
- `injection insecure command formatting` ×5
- `command injection insecure command formatting` ×5
- `code execution https` ×4
- `remote code execution https` ×4
- `insecure command concatenation` ×4
- `injection insecure command concatenation` ×4
- `command injection insecure command concatenation` ×4
- `leading remote code` ×3

### Account Takeover

- `leads account takeover` ×7
- `click account takeover` ×5
- `leading account takeover` ×5
- `account takeover https` ×5
- `full account takeover` ×4
- `subdomain takeover http` ×4
- `account takeover password` ×3
- `takeover password reset` ×3
- `account takeover password reset` ×3
- `idor account takeover` ×3
- `lead account takeover` ×3
- `account takeover without` ×3
- `takeover without user` ×3
- `without user interaction` ×3
- `leads account takeover without` ×3

### SQL Injection

- `time based injection` ×2
- `injection https htus` ×2
- `intensedebate injection time` ×2
- `injection time based` ×2
- `intensedebate injection time based` ×2

### XSS

- `protected reflected https` ×5
- `reflected https uber` ×5
- `https uber dfffb25d2cf6ceeb0a27` ×5
- `uber dfffb25d2cf6ceeb0a27 endpoint` ×5
- `protected reflected https uber` ×5
- `reflected https uber dfffb25d2cf6ceeb0a27` ×5
- `https uber dfffb25d2cf6ceeb0a27 endpoint` ×5
- `protected reflected https uber dfffb25d2cf6ceeb0a27` ×5
- `reflected https uber dfffb25d2cf6ceeb0a27 endpoint` ×5
- `query parameter generate` ×3
- `parameter generate protected` ×3
- `generate protected reflected` ×3
- `query parameter generate protected` ×3
- `parameter generate protected reflected` ×3
- `generate protected reflected https` ×3

### SSRF

- `full read ssrf` ×3
- `server side request` ×2
- `side request forgery` ×2
- `request forgery ssrf` ×2
- `server side request forgery` ×2
- `side request forgery ssrf` ×2
- `server side request forgery ssrf` ×2
- `ssrf lark docs` ×2

### Info Disclosure

- `critical information disclosure` ×3
- `sensitive data exposure` ×2
- `sensitive information disclosure` ×2

### Auth Bypass

- `authentication bypass leads` ×2
- `authentication bypass using` ×2

### IDOR / Access Control

- `insecure direct object` ×3
- `idor mtnmobad mtnbusiness` ×2
- `direct object reference` ×2
- `insecure direct object reference` ×2

### File Upload

- `unrestricted file upload` ×3
- `arbitrary file read` ×3

### Privilege Escalation

- `email confirmation bypass` ×2
- `privilege escalation from` ×2
- `escalation from user` ×2
- `privilege escalation from user` ×2

## Top Programs

- deptofdefense: 174 criticals
- h1-ctf: 85 criticals
- nodejs-ecosystem: 58 criticals
- mtn_group: 41 criticals
- ibb: 35 criticals
- gitlab: 33 criticals
- curl: 28 criticals
- valve: 25 criticals
- ibm: 20 criticals
- starbucks: 20 criticals
