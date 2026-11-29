# ParkEasy Database Schema & ER Diagram

## Entity Relationship Diagram

```mermaid
erDiagram
  USER {
    ObjectId _id PK
    string name
    string email UK
    string password
    enum role "driver | lot_manager | admin"
    string phone
    string defaultVehicleNumber
    boolean isActive
    array refreshTokens
  }

  LOT {
    ObjectId _id PK
    string name
    string code UK
    string address
    string city
    string description
    ObjectId manager FK
    number hourlyRate
    enum currency "USD | INR | EUR | GBP"
    boolean is24Hours
    string openTime
    string closeTime
    array floors
    array amenities
    boolean isActive
  }

  SLOT {
    ObjectId _id PK
    ObjectId lot FK
    string slotNumber
    string floor
    string zone
    enum vehicleType "car | bike | ev | accessible"
    number hourlyRateOverride
    enum status "available | occupied | maintenance"
    string notes
  }

  RESERVATION {
    ObjectId _id PK
    string bookingCode UK
    ObjectId driver FK
    ObjectId lot FK
    ObjectId slot FK
    string vehicleNumber
    enum vehicleType "car | bike | ev | accessible"
    date startTime
    date endTime
    date actualEntryTime
    date actualExitTime
    number hourlyRate
    number estimatedFee
    number durationMinutes
    number billedHours
    number finalFee
    enum status "reserved | active | completed | cancelled"
    enum paymentStatus "pending | paid | waived"
    date cancelledAt
    string cancellationReason
  }

  USER ||--o{ LOT : "manages (manager)"
  LOT ||--o{ SLOT : "contains (lot)"
  USER ||--o{ RESERVATION : "books (driver)"
  LOT ||--o{ RESERVATION : "hosts (lot)"
  SLOT ||--o{ RESERVATION : "assigned_to (slot)"
```

## Collections & Indexes

### 1. `users` (`User`)
- **Validation**: `name` (2-80 chars), `email` (regex + unique), `password` (min 6 chars, hashed via `bcrypt` pre-save hook, `select: false`), `role` enum (`driver`, `lot_manager`, `admin`).
- **Indexes**:
  - `{ email: 1 }` (`unique: true`)
  - `{ role: 1, isActive: 1 }`

### 2. `lots` (`Lot`)
- **Relationships**: `manager` references `User`.
- **Validation**: `code` (`^[A-Z0-9-]{3,16}$`, unique), `hourlyRate` (`0.5` to `500`), `openTime`/`closeTime` (`HH:MM`), `floors` (non-empty array), `amenities` enum.
- **Indexes**:
  - `{ code: 1 }` (`unique: true`)
  - `{ city: 1, isActive: 1 }`
  - `{ manager: 1, isActive: 1 }`
  - `{ name: 'text', address: 'text', city: 'text', code: 'text' }`

### 3. `slots` (`Slot`)
- **Relationships**: `lot` references `Lot`.
- **Validation**: `slotNumber` (required, uppercase), `vehicleType` (`car`, `bike`, `ev`, `accessible`), `status` (`available`, `occupied`, `maintenance`).
- **Indexes**:
  - `{ lot: 1, slotNumber: 1 }` (`unique: true`) — guarantees no duplicate bay codes inside a lot.
  - `{ lot: 1, floor: 1, zone: 1, status: 1 }`
  - `{ lot: 1, vehicleType: 1 }`

### 4. `reservations` (`Reservation`)
- **Relationships**: `driver` (`User`), `lot` (`Lot`), `slot` (`Slot`).
- **Validation**: `endTime > startTime` custom schema validator, `hourlyRate >= 0.5`, `vehicleNumber` (3-18 chars), `status` (`reserved`, `active`, `completed`, `cancelled`).
- **Overlap Prevention**: Queries `{ slot, status: { $in: ['reserved', 'active'] }, startTime: { $lt: endTime }, endTime: { $gt: startTime } }` serialized per-slot via `withSlotLock`.
- **Indexes**:
  - `{ bookingCode: 1 }` (`unique: true`)
  - `{ slot: 1, status: 1, startTime: 1, endTime: 1 }`
  - `{ lot: 1, status: 1, startTime: 1, endTime: 1 }`
  - `{ driver: 1, createdAt: -1 }`
  - `{ status: 1, actualExitTime: -1 }`
