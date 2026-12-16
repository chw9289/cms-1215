namespace CMS.API.Repositories;

/// <summary>
/// A write hit a foreign key (SQL 547): a row it refers to was deleted, or a row that refers to it was added,
/// after the controller's checks (another user's change in between).
/// </summary>
public class ReferenceMissingException(Exception inner) : Exception("Foreign key violation", inner);
